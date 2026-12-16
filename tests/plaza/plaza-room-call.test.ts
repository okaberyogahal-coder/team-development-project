import assert from 'node:assert/strict';
import test from 'node:test';
import {TokenVerifier, TrackSource, trackSourceToString} from 'livekit-server-sdk';
import {PLAZA_ROOM_CAPACITY, type PlazaRoomId} from '../../shared/plaza-rooms';
import {readClientWorldMessage, type WorldMessage} from '../../shared/plaza-world';
import {
  createPlazaCallService,
  normalizeLiveKitUrls,
  type PlazaCallService,
  type RemoveParticipantResult,
} from '../../server/plaza/call-service';
import {createPlazaRoomCoordinator} from '../../server/plaza/room-manager';

function createMockCallService(overrides?: {
  configured?: boolean;
  removeHandler?: (roomId: PlazaRoomId, userId: string) => Promise<RemoveParticipantResult>;
  issueFail?: boolean;
}) {
  const issued: Array<{roomId: PlazaRoomId; userId: string; nickname: string}> = [];
  const removed: Array<{roomId: PlazaRoomId; userId: string}> = [];
  const configured = overrides?.configured ?? true;

  const service: PlazaCallService = {
    isConfigured: () => configured,
    livekitRoomName: roomId => `test-plaza-${roomId}`,
    async issueAudioToken(input) {
      issued.push(input);
      if (overrides?.issueFail) throw new Error('boom');
      return {
        roomId: input.roomId,
        url: 'wss://example.livekit.cloud',
        token: `tok-${input.roomId}-${input.userId}-${issued.length}`,
        livekitRoom: `test-plaza-${input.roomId}`,
        expiresAt: Date.now() + 600_000,
      };
    },
    async removeParticipant(roomId, userId) {
      removed.push({roomId, userId});
      if (overrides?.removeHandler) return overrides.removeHandler(roomId, userId);
      return {ok: true};
    },
  };

  return {service, issued, removed};
}

function createHarness(service: PlazaCallService) {
  const inbox = new Map<string, WorldMessage[]>();
  const broadcasts: WorldMessage[] = [];
  const coordinator = createPlazaRoomCoordinator(service, {
    sendToMember(memberId, message) {
      const list = inbox.get(memberId) ?? [];
      list.push(message);
      inbox.set(memberId, list);
    },
    broadcastAll(message) {
      broadcasts.push(message);
    },
    broadcastOthers(_exclude, message) {
      broadcasts.push(message);
    },
  });
  return {
    coordinator,
    inbox,
    broadcasts,
    lastFor(memberId: string) {
      const list = inbox.get(memberId) ?? [];
      return list[list.length - 1];
    },
    messagesFor(memberId: string) {
      return inbox.get(memberId) ?? [];
    },
  };
}

test('normalizeLiveKitUrls converts wss/https cleanly and rejects invalid schemes', () => {
  assert.deepEqual(normalizeLiveKitUrls('wss://demo.livekit.cloud/'), {
    wsUrl: 'wss://demo.livekit.cloud',
    httpUrl: 'https://demo.livekit.cloud',
  });
  assert.deepEqual(normalizeLiveKitUrls('https://demo.livekit.cloud'), {
    wsUrl: 'wss://demo.livekit.cloud',
    httpUrl: 'https://demo.livekit.cloud',
  });
  assert.equal(normalizeLiveKitUrls('javascript:alert(1)'), null);
  assert.equal(normalizeLiveKitUrls(''), null);
});

test('createPlazaCallService signs audio-only microphone JWT for the requested room', async () => {
  const apiKey = 'APIkey1234567890';
  const apiSecret = 'SecretKey123456789012345678901234567890';
  const service = createPlazaCallService({
    LIVEKIT_URL: 'wss://demo.livekit.cloud',
    LIVEKIT_API_KEY: apiKey,
    LIVEKIT_API_SECRET: apiSecret,
    LIVEKIT_ROOM_PREFIX: 'melife-test',
  });
  assert.equal(service.isConfigured(), true);
  const creds = await service.issueAudioToken({
    roomId: 'cafe',
    userId: 'user-1',
    nickname: 'たろう',
  });
  assert.equal(creds.url, 'wss://demo.livekit.cloud');
  assert.equal(creds.livekitRoom, 'melife-test-cafe');

  const verifier = new TokenVerifier(apiKey, apiSecret);
  const claims = await verifier.verify(creds.token);
  assert.equal(claims.sub, 'user-1');
  assert.equal(claims.name, 'たろう');
  assert.equal(claims.video?.room, 'melife-test-cafe');
  assert.equal(claims.video?.roomJoin, true);
  assert.equal(claims.video?.canSubscribe, true);
  assert.equal(claims.video?.canPublishData, false);
  assert.deepEqual(claims.video?.canPublishSources, [trackSourceToString(TrackSource.MICROPHONE)]);
});

test('readClientWorldMessage validates pose and room control messages safely', () => {
  assert.deepEqual(readClientWorldMessage({x: 1, y: 0.3, z: 2, yaw: 90, speed: 1}), {
    type: 'pose',
    pose: {x: 1, y: 0.3, z: 2, yaw: 90, speed: 1},
  });
  assert.deepEqual(readClientWorldMessage({type: 'enterRoom', roomId: 'learn', requestId: 'req-1'}), {
    type: 'enterRoom',
    roomId: 'learn',
    requestId: 'req-1',
  });
  assert.equal(readClientWorldMessage({type: 'enterRoom', roomId: 'unknown', requestId: 'req-1'}), null);
  assert.equal(readClientWorldMessage({type: 'enterRoom', roomId: 'learn', requestId: 'bad id!'}), null);
  assert.deepEqual(readClientWorldMessage({type: 'leaveRoom', requestId: 'req-2'}), {
    type: 'leaveRoom',
    requestId: 'req-2',
  });
  assert.deepEqual(readClientWorldMessage({type: 'requestCallToken', requestId: 'req-3'}), {
    type: 'requestCallToken',
    requestId: 'req-3',
  });
});

test('enforces 8-user room capacity and frees slot on leave or disconnect', async () => {
  const {service, removed} = createMockCallService();
  const h = createHarness(service);

  for (let i = 1; i <= PLAZA_ROOM_CAPACITY; i++) {
    h.coordinator.registerMember(`u${i}`, `User ${i}`);
    await h.coordinator.enterRoom(`u${i}`, 'learn', `r${i}`);
    assert.equal(h.coordinator.getRoomId(`u${i}`), 'learn');
  }
  assert.equal(h.coordinator.getRoomCounts().learn, 8);

  // 9th user must be rejected as full
  h.coordinator.registerMember('u9', 'User 9');
  await h.coordinator.enterRoom('u9', 'learn', 'r9');
  assert.equal(h.coordinator.getRoomId('u9'), null);
  const errMsg = h.lastFor('u9');
  assert.equal(errMsg?.type, 'roomError');
  if (errMsg?.type === 'roomError') {
    assert.equal(errMsg.code, 'full');
    assert.equal(errMsg.counts.learn, 8);
  }

  // Disconnecting u1 frees a slot and triggers removeParticipant
  h.coordinator.removeMember('u1');
  assert.equal(h.coordinator.getRoomCounts().learn, 7);
  assert.deepEqual(removed, [{roomId: 'learn', userId: 'u1'}]);

  // Now u9 can enter
  await h.coordinator.enterRoom('u9', 'learn', 'r9-retry');
  assert.equal(h.coordinator.getRoomId('u9'), 'learn');
  assert.equal(h.coordinator.getRoomCounts().learn, 8);
});

test('BR-04: refuses switching room if removing participant from old room fails, and rolls back reservation', async () => {
  let allowRemove = false;
  const {service, issued} = createMockCallService({
    removeHandler: async () => (allowRemove ? {ok: true} : {ok: false, reason: 'timeout'}),
  });
  const h = createHarness(service);
  h.coordinator.registerMember('u1', 'たろう');
  await h.coordinator.enterRoom('u1', 'cafe', 'r1');
  assert.equal(h.coordinator.getRoomId('u1'), 'cafe');
  const issuedBefore = issued.length;

  // Attempt switch to hobby while removeParticipant fails
  await h.coordinator.enterRoom('u1', 'hobby', 'r2');
  assert.equal(h.coordinator.getRoomId('u1'), 'cafe');
  assert.equal(h.coordinator.getRoomCounts().cafe, 1);
  assert.equal(h.coordinator.getRoomCounts().hobby, 0);
  assert.equal(issued.length, issuedBefore);
  const errMsg = h.lastFor('u1');
  assert.equal(errMsg?.type, 'roomError');
  if (errMsg?.type === 'roomError') assert.equal(errMsg.code, 'leave_failed');

  // Once removeParticipant succeeds, room switch completes cleanly
  allowRemove = true;
  await h.coordinator.enterRoom('u1', 'hobby', 'r3');
  assert.equal(h.coordinator.getRoomId('u1'), 'hobby');
  assert.equal(h.coordinator.getRoomCounts().cafe, 0);
  assert.equal(h.coordinator.getRoomCounts().hobby, 1);
  assert.equal(issued.length, issuedBefore + 1);
  assert.equal(issued[issued.length - 1].roomId, 'hobby');
});

test('BR-03 & BR-07: counts reservation during async switch and rejects concurrent switch', async () => {
  let resolveRemove!: (result: RemoveParticipantResult) => void;
  const {service} = createMockCallService({
    removeHandler: () => new Promise<RemoveParticipantResult>(resolve => { resolveRemove = resolve; }),
  });
  const h = createHarness(service);
  h.coordinator.registerMember('u1', 'たろう');
  await h.coordinator.enterRoom('u1', 'cafe', 'r1');

  const switchPromise = h.coordinator.enterRoom('u1', 'story', 'r2');
  // While switching, both old room and reserved room are counted
  assert.equal(h.coordinator.getRoomCounts().cafe, 1);
  assert.equal(h.coordinator.getRoomCounts().story, 1);

  // Concurrent switch attempt is rejected as busy
  await h.coordinator.enterRoom('u1', 'hobby', 'r3');
  const busyMsg = h.lastFor('u1');
  assert.equal(busyMsg?.type, 'roomError');
  if (busyMsg?.type === 'roomError') assert.equal(busyMsg.code, 'busy');

  resolveRemove({ok: true});
  await switchPromise;
  assert.equal(h.coordinator.getRoomId('u1'), 'story');
  assert.equal(h.coordinator.getRoomCounts().cafe, 0);
  assert.equal(h.coordinator.getRoomCounts().story, 1);
});

test('requestCallToken uses authoritative server room and rejects lobby users', async () => {
  const {service, issued} = createMockCallService();
  const h = createHarness(service);
  h.coordinator.registerMember('u1', 'はなこ');

  // In lobby -> rejected
  await h.coordinator.requestCallToken('u1', 'tok-1');
  const err = h.lastFor('u1');
  assert.equal(err?.type, 'roomError');
  if (err?.type === 'roomError') assert.equal(err.code, 'not_in_room');
  assert.equal(issued.length, 0);

  // Enter room -> token issued for server room
  await h.coordinator.enterRoom('u1', 'story', 'enter-1');
  assert.equal(issued.length, 1);
  await h.coordinator.requestCallToken('u1', 'tok-2');
  assert.equal(issued.length, 2);
  assert.equal(issued[1].roomId, 'story');

  // Leave room -> no longer allowed
  await h.coordinator.leaveRoom('u1', 'leave-1');
  assert.equal(h.coordinator.getRoomId('u1'), null);
  await h.coordinator.requestCallToken('u1', 'tok-3');
  assert.equal(issued.length, 2);
});

test('unconfigured LiveKit still manages room membership and sends callUnavailable', async () => {
  const {service} = createMockCallService({configured: false});
  const h = createHarness(service);
  h.coordinator.registerMember('u1', 'さくら');
  await h.coordinator.enterRoom('u1', 'hobby', 'r1');

  assert.equal(h.coordinator.getRoomId('u1'), 'hobby');
  assert.equal(h.coordinator.getRoomCounts().hobby, 1);
  const msgs = h.messagesFor('u1');
  assert.equal(msgs[0]?.type, 'roomChanged');
  assert.equal(msgs[1]?.type, 'callUnavailable');
  if (msgs[1]?.type === 'callUnavailable') assert.equal(msgs[1].reason, 'not_configured');
});
