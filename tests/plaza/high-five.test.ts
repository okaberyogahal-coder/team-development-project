import assert from 'node:assert/strict';
import test from 'node:test';
import {createHighFives} from '../../server/plaza/high-five';
import {highFiveObstacle, readHighFiveCommand, type HighFiveNotice, type WorldPose} from '../../shared/plaza-world';

const standing: WorldPose = {x: 0, y: 0, z: 0, yaw: 0, speed: 0};
function scene() {
  let time = 100;
  let friends = true;
  const player = (id: string, x: number) => ({id, peer: {nickname: id, pose: {...standing, x}}});
  const a = player('a', 0), b = player('b', 1), c = player('c', .1);
  const online = new Map([a,b,c].map(p => [p.id, p]));
  const notices: [string, HighFiveNotice][] = [];
  const plays: string[][] = [];
  const service = createHighFives(online, async () => friends,
    (p, msg) => notices.push([p.id, msg]), (x,y) => plays.push([x,y]), () => time);
  const invite = (from = a) => service.handle(from, {type: 'high-five-invite', targetId: b.id});
  function reply(from = b, accept = true) {
    const prompt = notices[0][1];
    assert.equal(prompt.type, 'high-five-pending');
    return service.handle(from, {type: 'high-five-reply', inviteId: prompt.inviteId, accept});
  }
  return {a,b,c,service,online,notices,plays,invite,reply,unfriend() { friends = false; },
    advance(ms: number) { time += ms; service.tick(); }};
}

test('only the recipient can accept, exactly once, with the active invitation ID', async () => {
  const s = scene();
  await s.invite();
  assert.deepEqual(s.notices.map(([id,n]) => [id, n.type === 'high-five-pending' && n.incoming]), [['a',false],['b',true]]);
  await s.reply(s.a);
  await s.reply(s.c);
  await s.service.handle(s.b, {type: 'high-five-reply', inviteId: 'stale', accept: true});
  assert.deepEqual(s.plays, []);
  await Promise.all([s.reply(), s.reply()]);
  await s.reply();
  assert.deepEqual(s.plays, [['a','b']]);
  await s.invite(s.c);
  assert.deepEqual(s.notices.at(-1), ['c', {type: 'high-five-end', reason: 'busy'}]);
});

test('friendship required both before notifying the recipient and at acceptance', async () => {
  const s = scene();
  s.unfriend();
  await s.invite();
  assert.deepEqual(s.notices, [['a',{type:'high-five-end', reason:'unavailable'}]]);
  const t = scene();
  await t.invite();
  t.unfriend();
  await t.reply();
  assert.equal(t.plays.length, 0);
  assert.equal(t.notices.at(-1)?.[1].type, 'high-five-end');
});

test('moving, different floors, overlap, sitting, jumping and excessive distance are excluded', () => {
  for (const patch of [{speed: 1}, {action: 1}, {action: 2}, {x: .1}, {x: 1.61}, {y: .21}] as const)
    assert.ok(highFiveObstacle(standing, {...standing, x: 1, ...patch}));
  for (const x of [.5, 1.6]) assert.equal(highFiveObstacle(standing, {...standing, x}), null);
  assert.equal(readHighFiveCommand({type:'high-five',fromId:'a',toId:'b'}), null);
  assert.equal(readHighFiveCommand({type:'high-five-reply',inviteId:'123',accept:'true'}), null);
});

test('expiry, refusal, sender cancellation, walking away or disconnect invalidate late replies', async () => {
  for (const action of ['timeout','decline','withdraw','walk','disconnect','sit']) {
    const s = scene();
    await s.invite();
    if (action === 'timeout') s.advance(12000);
    if (action === 'decline') await s.reply(s.b, false);
    if (action === 'withdraw') await s.reply(s.a, false);
    if (action === 'walk') { s.b.peer.pose.x = 3; s.advance(100); s.b.peer.pose.x = 1; }
    if (action === 'disconnect') { s.online.delete('a'); s.service.remove(s.a); }
    if (action === 'sit') s.a.peer.pose.action = 2;
    await s.reply();
    assert.equal(s.plays.length, 0, action);
    assert.equal(s.notices.at(-1)?.[1].type, 'high-five-end', action);
  }
});

test('concurrent invitations cannot double book, and cancellation wins during the DB read', async () => {
  const s = scene();
  await Promise.all([s.invite(), s.invite(s.c)]);
  assert.equal(s.notices.filter(([,n]) => n.type === 'high-five-pending').length, 2);
  const accepting = s.reply();
  await s.reply(s.a, false);
  await accepting;
  assert.equal(s.plays.length, 0);
});

test('reconnecting during validation invalidates the old connection', async () => {
  const s = scene();
  const sending = s.invite();
  s.online.set('b', {...s.b});
  await sending;
  assert.deepEqual(s.notices, [['a',{type:'high-five-end',reason:'unavailable'}]]);
});

test('a database error fails closed and never forwards an invitation', async () => {
  const {a,b,online,notices,plays} = scene();
  const service = createHighFives(online, async () => { throw new Error('offline'); },
    (p, msg) => notices.push([p.id, msg]), (x,y) => plays.push([x,y]));
  await service.handle(a, {type:'high-five-invite', targetId:b.id});
  assert.deepEqual(notices, [['a',{type:'high-five-end',reason:'unavailable'}]]);
  assert.equal(plays.length, 0);
});
