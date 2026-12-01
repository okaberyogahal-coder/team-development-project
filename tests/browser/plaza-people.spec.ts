import {randomUUID} from 'node:crypto';
import {expect, test, type FrameLocator, type Page} from '@playwright/test';
import {createDatabase} from '../../server/db/connection';
import {DEFAULT_AVATAR_CHOICE, type AvatarChoice} from '../../shared/avatar-types';
import {authTestDatabaseUrl} from '../support/auth-database';

const database = createDatabase(authTestDatabaseUrl());
test.afterAll(() => database.$disconnect());

async function register(page: Page, origin: string, nickname: string) {
  const email = 'plaza-' + randomUUID() + '@example.invalid';
  const password = 'plaza-browser-test-123';
  const response = await page.request.post('/api/account/signup', {
    headers: {Origin: origin},
    data: {
      email, password, confirmation: password, nickname, avatar: 'cat', gender: 'female', age: 32,
      adult: true, terms: true, privacy: true, interests: [], teaches: ['写真'], wantsToLearn: ['園芸'],
      strengths: '非公開の得意なこと', goal: '非公開の目標',
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return database.user.findUniqueOrThrow({where: {email}, select: {id: true, email: true}});
}

test('real plaza lists active accounts, shows public profiles and sends an existing friend request', async ({page, browser, baseURL}) => {
  const origin = new URL(baseURL!).origin;
  const peerContext = await browser.newContext({baseURL});
  const outsiderContext = await browser.newContext({baseURL});
  const ids: string[] = [];
  try {
    expect((await page.request.post('/api/plaza/people', {headers: {Origin: origin}})).status()).toBe(401);
    const peerPage = await peerContext.newPage();
    const outsiderPage = await outsiderContext.newPage();
    const viewer = await register(page, origin, '広場の送信者');
    ids.push(viewer.id);
    const peer = await register(peerPage, origin, '広場の受信者');
    ids.push(peer.id);
    ids.push((await register(outsiderPage, origin, '広場の外の利用者')).id);
    await Promise.all([page.goto('/plaza'), peerPage.goto('/plaza')]);

    const people = (tab: Page) => tab.getByRole('button', {name: '広場にいる人', exact: true});
    await expect(people(peerPage)).toBeVisible({timeout: 60_000});
    await expect(people(page)).toBeVisible({timeout: 60_000});
    await people(page).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', {name: '広場の受信者', exact: true}).click({timeout: 20_000});
    await expect(dialog).toContainText('ミドル');
    await expect(dialog).toContainText('写真');
    await expect(dialog).toContainText('園芸');
    await expect(dialog).not.toContainText(peer.email!);
    await expect(dialog).not.toContainText('非公開');

    const roster = await page.request.post('/api/plaza/people', {headers: {Origin: origin, 'X-Profile-Owner': viewer.id}});
    expect(await roster.json()).toEqual({people: [{
      id: peer.id, nickname: '広場の受信者', ageBadge: 'ミドル',
      teaches: ['写真'], wantsToLearn: ['園芸'], connectionStatus: 'none',
    }]});
    const changedOwner = await page.request.post('/api/friends', {
      headers: {Origin: origin, 'X-Profile-Owner': peer.id}, data: {targetId: peer.id},
    });
    expect(changedOwner.status()).toBe(409);

    await dialog.getByRole('button', {name: 'フレンド申請を送る'}).click();
    await expect(dialog.getByText('フレンド申請を送りました。')).toBeVisible();
    await expect(dialog.getByText('申請済み')).toBeVisible();
    const received = await (await peerPage.request.get('/api/friends')).json();
    expect(received.incoming).toEqual([expect.objectContaining({id: viewer.id})]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(people(page)).toBeFocused();

    await peerPage.getByRole('button', {name: 'ログアウト', exact: true}).click();
    await expect(people(peerPage)).toHaveCount(0);
    const remaining = await page.request.post('/api/plaza/people', {headers: {Origin: origin, 'X-Profile-Owner': viewer.id}});
    expect(await remaining.json()).toEqual({people: []});
  } finally {
    await Promise.all([peerContext.close(), outsiderContext.close()]);
    await database.user.deleteMany({where: {id: {in: ids}}});
  }
});

type Point = {x: number; y: number; z: number};
type RemoteAvatar = {id: string; position: Point; screen: Point; yaw: number; speed: number; avatarChoice?: AvatarChoice};
type WorldReceipt = {panel: string; plazaAvatars: RemoteAvatar[]};

function readWorld(world: FrameLocator): Promise<WorldReceipt> {
  return world.locator('body').evaluate(() => {
    const frame = window as unknown as {
      unityInstance: {SendMessage: (object: string, method: string) => void};
      melifeWorldInteraction?: WorldReceipt;
    };
    delete frame.melifeWorldInteraction;
    frame.unityInstance.SendMessage('MiraiLife', 'ReportWebInteraction');
    if (!frame.melifeWorldInteraction) throw new Error('Unity did not report its scene state');
    return frame.melifeWorldInteraction;
  });
}

async function enterPlaza(page: Page) {
  await page.goto('/plaza');
  const world = page.frameLocator('iframe[title="ミライフ Unityワールド"]');
  await expect(world.locator('body')).toHaveAttribute('data-unity-state', 'ready', {timeout: 100_000});
  await expect(world.locator('body')).toHaveAttribute('data-session-state', 'authenticated');
  await expect(page.getByRole('button', {name: '広場にいる人', exact: true})).toBeVisible();
  if ((await readWorld(world)).panel === 'Intro') {
    await page.bringToFront();
    await world.locator('canvas').focus();
    await page.keyboard.press('Enter', {delay: 150});
  }
  await expect.poll(async () => (await readWorld(world)).panel).toBe('None');
  return world;
}

test('two Unity players see saved appearances and movement, then send a friend request by clicking the remote avatar', async ({page, browser, baseURL}) => {
  const origin = new URL(baseURL!).origin;
  const otherContext = await browser.newContext({baseURL});
  const ids: string[] = [];
  try {
    const other = await otherContext.newPage();
    const first = await register(page, origin, '同期テストの送信者');
    ids.push(first.id);
    const second = await register(other, origin, '同期テストの受信者');
    ids.push(second.id);
    const appearances = [
      {...DEFAULT_AVATAR_CHOICE, baseAvatarId: 'young-woman', topColor: '#2E96FE'},
      {...DEFAULT_AVATAR_CHOICE, baseAvatarId: 'elderly-woman', topColor: '#DB467A'},
    ];
    for (const [index, tab] of [page, other].entries()) {
      const saved = await tab.request.put('/api/account/avatar', {
        headers: {Origin: origin, 'X-Profile-Owner': ids[index]},
        data: {version: 0, appearance: {version: 3, assetProfile: 'v3-unified-20261104', choice: appearances[index]}},
      });
      expect(saved.ok(), await saved.text()).toBe(true);
    }

    const firstWorld = await enterPlaza(page);
    const secondWorld = await enterPlaza(other);
    const remote = async (world: FrameLocator, id: string) => (await readWorld(world)).plazaAvatars.find(avatar => avatar.id === id);
    await expect.poll(() => remote(firstWorld, second.id)).toMatchObject({avatarChoice: appearances[1]});
    await expect.poll(() => remote(secondWorld, first.id)).toMatchObject({avatarChoice: appearances[0]});

    async function walk(tab: Page, ownWorld: FrameLocator, observer: FrameLocator, id: string, key: string) {
      const before = (await remote(observer, id))!;
      await tab.bringToFront();
      await ownWorld.locator('canvas').focus();
      await tab.keyboard.down(key);
      try {
        await expect.poll(async () => {
          const avatar = await remote(observer, id);
          return avatar && avatar.speed > 0.4 && Math.hypot(avatar.position.x - before.position.x, avatar.position.z - before.position.z) > 0.8;
        }, {timeout: 10_000}).toBe(true);
      } finally {
        await tab.keyboard.up(key);
      }
      await expect.poll(async () => (await remote(observer, id))?.speed ?? Infinity).toBeLessThan(0.1);
      return before.yaw;
    }

    await walk(page, firstWorld, secondWorld, first.id, 'KeyS');
    const oldYaw = await walk(other, secondWorld, firstWorld, second.id, 'KeyD');
    await expect.poll(async () => Math.abs(Math.sin((((await remote(firstWorld, second.id))?.yaw ?? oldYaw) - oldYaw) * Math.PI / 180))).toBeGreaterThan(0.3);
    await walk(other, secondWorld, firstWorld, second.id, 'KeyW');

    await page.bringToFront();
    const canvas = firstWorld.locator('#unity-canvas');
    const bounds = (await canvas.boundingBox())!;
    const target = (await remote(firstWorld, second.id))!.screen;
    expect(target.z).toBeGreaterThan(0);
    expect(target.x).toBeGreaterThan(0);
    expect(target.x).toBeLessThan(1);
    await canvas.click({position: {x: bounds.width * target.x, y: bounds.height * (1 - target.y)}, delay: 150});
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', {name: '同期テストの受信者'})).toBeVisible();
    await dialog.getByRole('button', {name: 'フレンド申請を送る'}).click();
    await expect(dialog.getByText('申請済み')).toBeVisible();

    await other.goto('/friends');
    await expect(other.getByText('同期テストの送信者', {exact: true})).toBeVisible();
    await expect.poll(async () => (await readWorld(firstWorld)).plazaAvatars).toEqual([]);
    await enterPlaza(other);
    await expect.poll(async () => (await readWorld(firstWorld)).plazaAvatars.map(avatar => avatar.id)).toEqual([second.id]);
    await other.getByRole('button', {name: 'ログアウト', exact: true}).click();
    await expect.poll(async () => (await readWorld(firstWorld)).plazaAvatars).toEqual([]);
  } finally {
    await otherContext.close();
    await page.goto('about:blank');
    await database.user.deleteMany({where: {id: {in: ids}}});
  }
});
