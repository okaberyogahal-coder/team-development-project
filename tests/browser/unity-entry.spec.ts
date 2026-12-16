import { test, expect } from '@playwright/test';

test('広場の初期化中に同じフレームへ終了通知を送らない', async ({page}) => {
  await page.route('**/unity/FutureCity/index.html*', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><body><script>
      addEventListener('message', event => {
        if (event.source !== parent || event.origin !== location.origin) return;
        const type = event.data?.type;
        if (type === 'melife:quit') document.body.dataset.quit = 'true';
        if (type === 'melife:initialize') document.body.dataset.started = 'true';
      });
      const announce = () => {
        parent.postMessage({type:'melife:session-header',state:'guest'}, location.origin);
        parent.postMessage({type:'melife:ready'}, location.origin);
      };
      const timer = setInterval(() => {
        if (document.body.dataset.started) clearInterval(timer);
        else announce();
      }, 100);
    </script></body>`,
  }));
  await page.goto('/plaza');
  const body = page.frameLocator('iframe.unity-frame').locator('body');
  await expect(body).toHaveAttribute('data-started', 'true');
  await expect(body).not.toHaveAttribute('data-quit', 'true');
});

test('TOPからUnityワールドを開き、TOPへ戻れる', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: '広場を体験', exact: true }).first().click();
  await expect(page).toHaveURL(/\/plaza$/);
  await expect(page.getByTitle('ミライフ Unityワールド')).toBeVisible();
  await expect(page.getByTitle('ミライフ Unityワールド')).toHaveAttribute('src', '/unity/FutureCity/index.html');
  await page.getByRole('link', { name: 'TOPへ戻る', exact: true }).click();
  await expect(page).toHaveURL('/');
});

test('Unityワールド本体がブラウザー内で起動する', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /Exception|abort\(|failed to load|could not be loaded/i.test(message.text())) errors.push(message.text());
  });
  await page.goto('/plaza');
  const world = page.frameLocator('iframe[title="ミライフ Unityワールド"]');
  await expect(world.locator('body')).toHaveAttribute('data-unity-state', 'ready', { timeout: 150000 });
  const canvas = world.locator('#unity-canvas');
  await expect(canvas).toBeVisible();
  await expect(world.locator('#loading')).toBeHidden();
  await canvas.focus();
  await expect(canvas).toBeFocused();
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('melife-unity-world.png') });
});

// Unity must begin loading before client-side profile hydration.
test('初期HTMLからUnityを読み込み、再読み込み時の空画面を防ぐ', async ({ request }) => {
  for (const route of ['/plaza']) {
    const response = await request.get(route);
    expect(response.ok()).toBe(true);
    expect(await response.text()).toMatch(/<iframe[^>]+src="\/unity\/FutureCity\/index.html/);
  }
});

test('未ログインのアバター作成はログインへ案内する',async({page})=>{await page.goto('/avatar');await expect(page).toHaveURL(/\/login\?next=avatar$/);});

test('広場の「教える」から本人用の教材管理を開ける', async ({page}) => {
  test.setTimeout(180_000);
  await page.goto('/plaza');
  const world = page.frameLocator('iframe[title="ミライフ Unityワールド"]');
  await expect(world.locator('body')).toHaveAttribute('data-unity-state', 'ready', {timeout: 150_000});
  await expect(world.locator('#loading')).toBeHidden();
  const canvas = world.locator('#unity-canvas');
  const currentPanel = () => canvas.evaluate(() => {
    const app = window as unknown as {
      unityInstance: {SendMessage: (object: string, method: string) => void};
      melifeWorldInteraction?: {panel: string};
    };
    app.unityInstance.SendMessage('MiraiLife', 'ReportWebInteraction');
    return app.melifeWorldInteraction?.panel;
  });
  await page.getByRole('button', {name: '3D広場へ参加する'}).click();
  await expect.poll(currentPanel).toBe('None');
  await page.keyboard.press('2', {delay: 150});
  await expect.poll(currentPanel).toBe('Teach');
  await page.getByRole('button', {name: '自分の教材を管理する'}).click();
  await expect(page).toHaveURL(/\/login\?next=materials-manage$/);
});

test('未来ナビをキーボードで閉じても提案が残り、公開教材の詳細を開ける', async ({page}) => {
  const material = {id: '393bbb42-0b37-4d89-8c01-3c3145ab510c', title: '写真の基本', description: '公開された教材', version: 1, topics: ['写真'], published: true};
  const suggestion = {theme: '近所の写真を撮る', reason: '写真に興味があるため', firstStep: '近所で一枚撮る', basis: 'interest', evidenceIds: ['interest:1'], relatedMaterialIds: [material.id]};
  const detail = {title: material.title, description: '窓辺でやわらかな光を試します。', category: '写真', kind: 'DOCUMENT'};
  await page.route('**/unity/**', route => route.abort());
  await page.route('**/api/ai-navi', route => route.fulfill({json: route.request().method() === 'POST' ? {suggestions: [suggestion]} : {
    history: [], interests: [{id: 'interest:1', label: '写真'}], materials: [material], configured: true, provider: 'gemini',
    revision: 'v1', questionRevisions: {discover: 'v1', history: 'v1', interest: 'v1', popularity: 'v1'},
    popularity: {start: 0, end: 0, activeUsers: 0, items: []},
  }}));
  await page.route(`**/api/ai-navi/materials/${material.id}`, route => route.fulfill({json: detail}));
  await page.goto('/plaza');
  const trigger = page.getByRole('button', {name: '未来ナビ', exact: true});
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', {name: 'AI未来ナビ'});
  await dialog.getByRole('radio', {name: '興味のあることから、何を始められる？'}).check();
  await dialog.getByRole('button', {name: '同意してナビに聞く'}).click();
  await expect(dialog.getByRole('heading', {name: suggestion.theme})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('radio', {name: '興味のあることから、何を始められる？'})).toBeChecked();
  await expect(dialog.getByRole('heading', {name: suggestion.theme})).toBeVisible();
  await dialog.getByText(`${material.title}の詳細`, {exact: true}).filter({visible: true}).click();
  await expect(dialog.getByText(detail.description)).toBeVisible();
});

test('広場にいる人・未来ナビ・空切替の操作後にクリックなしで3Dキャンバスへフォーカスが戻る', async ({page}) => {
  await page.route('**/api/plaza/people', route => route.fulfill({json: {people: []}}));
  await page.route('**/api/ai-navi', route => route.fulfill({json: {
    history: [], interests: [], materials: [], configured: false, provider: 'none',
    revision: 'v1', questionRevisions: {discover: 'v1', history: 'v1', interest: 'v1', popularity: 'v1'},
    popularity: {start: 0, end: 0, activeUsers: 0, items: []},
  }}));
  await page.routeWebSocket('**/api/plaza/world', socket => {
    socket.onMessage(() => {
      socket.send(JSON.stringify({type: 'snapshot', peers: [], roomCounts: {learn: 0, story: 0, cafe: 0, hobby: 0}}));
    });
  });
  await page.route('**/unity/FutureCity/index.html*', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><body><canvas id="unity-canvas" tabindex="0"></canvas><script>
      const canvas = document.getElementById('unity-canvas');
      const post = msg => parent.postMessage(msg, location.origin);
      addEventListener('message', ({data}) => {
        if (data?.type === 'melife:host-session-header') {
          post({type:'melife:session-header', authenticated:true, ownerId:'u-focus', state:'authenticated', status:'テスト参加中', busy:false, canRetry:false, error:''});
        }
        if (data?.type === 'melife:focus-canvas') canvas.focus();
      });
    </script></body>`,
  }));

  await page.goto('/plaza');
  const world = page.frameLocator('iframe[title="ミライフ Unityワールド"]');
  const canvas = world.locator('#unity-canvas');
  const peopleBtn = page.getByRole('button', {name: '広場にいる人', exact: true});
  await expect(peopleBtn).toBeVisible();

  // 1. 広場にいる人 -> 閉じる（クリック）で即座にキャンバスへフォーカス復帰
  await peopleBtn.click();
  const peopleDialog = page.getByRole('dialog', {name: '広場にいる人'});
  await expect(peopleDialog).toBeVisible();
  await peopleDialog.getByRole('button', {name: '閉じる'}).click();
  await expect(peopleDialog).toBeHidden();
  await expect(canvas).toBeFocused();

  // 2. 未来ナビ -> 閉じる（クリック）で即座にキャンバスへフォーカス復帰
  await page.getByRole('button', {name: '未来ナビ', exact: true}).click();
  const naviDialog = page.getByRole('dialog', {name: 'AI未来ナビ'});
  await expect(naviDialog).toBeVisible();
  await naviDialog.getByRole('button', {name: '閉じる'}).click();
  await expect(naviDialog).toBeHidden();
  await expect(canvas).toBeFocused();

  // 3. 空切替ドックをクリックしてもキャンバスへフォーカス復帰
  await page.locator('.melife-sky-dock button', {hasText: '夜'}).click();
  await expect(canvas).toBeFocused();

  // 4. Esc で閉じてボタンにフォーカスが残っても、W キーを押せばキャンバスへ復帰
  await peopleBtn.click();
  await expect(peopleDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(peopleDialog).toBeHidden();
  await expect(peopleBtn).toBeFocused();
  await page.keyboard.press('w');
  await expect(canvas).toBeFocused();
});
