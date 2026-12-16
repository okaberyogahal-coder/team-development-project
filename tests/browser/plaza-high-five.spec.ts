import {expect, test, type Page, type WebSocketRoute} from '@playwright/test';
import {createHighFives} from '../../server/plaza/high-five';
import {readHighFiveCommand, type WorldMessage, type WorldPose} from '../../shared/plaza-world';

test('two friends can invite, accept and deliver the same animation to both Unity frames', async ({page, browser, baseURL}) => {
  const second = await browser.newPage({baseURL, viewport: {width: 390, height: 844}});
  const pose: WorldPose = {x: 0, y: 0, z: 0, speed: 0, yaw: 0};
  const a = {id: 'a', peer: {nickname: 'あおい', pose}};
  const b = {id: 'b', peer: {nickname: 'さくら', pose: {...pose, x: 1}}};
  const sockets = new Map<string, WebSocketRoute>();
  const send = (id: string, message: WorldMessage) => sockets.get(id)!.send(JSON.stringify(message));
  const service = createHighFives(new Map([[a.id, a], [b.id, b]]), async () => true,
    (player, notice) => send(player.id, notice),
    (fromId, toId) => { for (const id of sockets.keys()) send(id, {type: 'high-five', fromId, toId}); });

  async function enter(tab: Page, self: typeof a, other: typeof a) {
    const friend = {id: other.id, nickname: other.peer.nickname, teaches: [], wantsToLearn: [], connectionStatus: 'friend'};
    await tab.route('**/api/plaza/people', route => route.fulfill({json: {people: [friend]}}));
    await tab.route('**/unity/FutureCity/index.html*', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body><script>
        const post = msg => parent.postMessage(msg, location.origin);
        addEventListener('message', ({data}) => {
          if (data.type === 'melife:host-session-header') {
            post({type:'melife:session-header', authenticated:true, ownerId:'${self.id}', state:'authenticated',
              status:'参加中', busy:false, canRetry:false, error:''});
            post({type:'melife:plaza-pose', pose:${JSON.stringify(self.peer.pose)}});
          }
          if (data.type === 'melife:plaza-world' && data.message.type === 'high-five') {
            document.body.dataset.pair = data.message.fromId + '-' + data.message.toId;
          }
        });
      </script></body>`,
    }));
    await tab.routeWebSocket('**/api/plaza/world', socket => {
      sockets.set(self.id, socket);
      socket.onMessage(raw => {
        const command = readHighFiveCommand(JSON.parse(raw.toString()));
        if (command) void service.handle(self, command);
        else send(self.id, {type: 'snapshot', peers: [{id: other.id, ...other.peer, avatarId: 'cat', gender: 'female', appearance: null}]});
      });
    });
    await tab.goto('/plaza');
    await expect.poll(() => sockets.has(self.id)).toBe(true);
  }

  try {
    await Promise.all([enter(page, a, b), enter(second, b, a)]);
    await page.getByRole('button', {name: '広場にいる人'}).click();
    await page.getByRole('button', {name: 'さくら', exact: true}).click();
    const invite = page.getByRole('button', {name: 'ハイタッチに誘う'});
    await expect(invite).toBeEnabled();
    send('a', {type:'poses', updates:[{id:'b',pose:{...pose,x:4}}]});
    await expect(invite).toBeDisabled();
    send('a', {type:'poses', updates:[{id:'b',pose:b.peer.pose}]});
    await invite.click();
    await expect(page.getByText('さくらさんの返事を待っています…')).toBeVisible();
    await expect(second.getByText('あおいさんとハイタッチしますか？')).toBeVisible();
    await second.getByRole('button', {name:'ハイタッチする'}).click();
    for (const tab of [page,second]) {
      await expect(tab.frameLocator('.unity-frame').locator('body')).toHaveAttribute('data-pair', 'a-b');
      await expect(tab.locator('.world-high-five')).toHaveCount(0);
    }
  } finally {
    await second.close();
  }
});
