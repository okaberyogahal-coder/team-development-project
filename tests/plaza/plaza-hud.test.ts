import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePlazaHostHudState} from '../../shared/plaza-hud';

test('normalizes Unity JsonUtility DTO flags for null person, roomTopics, and lobby roomId', () => {
  const lobby = normalizePlazaHostHudState({
    panel: 'None',
    authenticated: true,
    nickname: 'たろう',
    roomId: '',
    roomName: '',
    roomCount: 0,
    participantCount: 3,
    roomCounts: {learn: 2, story: 0, cafe: 1, hobby: 0},
    guide: {active: false, label: '', arrow: '', distance: 0},
    prompt: {kind: 'seat', title: '椅子・ベンチ', sub: '座れます', button: '座る（E）', accent: '#0755cf', dismissible: false},
    toastText: '',
    toastSeq: 1,
    profile: {authenticated: true, name: 'たろう', teaches: ['料理'], learns: ['写真']},
    person: {name: '', ageBadge: '', bio: '', teaches: [], learns: [], quals: []},
    hasPerson: false,
    connectSuggestions: [],
    roomTopics: {roomId: '', roomName: '', accent: '', index: 0, topics: []},
    hasRoomTopics: false,
    lookSensitivity: 1.2,
    userScale: 1.15,
  });

  assert.ok(lobby);
  assert.equal(lobby.panel, 'None');
  assert.equal(lobby.roomId, null);
  assert.equal(lobby.person, null);
  assert.equal(lobby.roomTopics, null);
  assert.deepEqual(lobby.roomCounts, {learn: 2, story: 0, cafe: 1, hobby: 0});
  assert.equal(lobby.prompt.kind, 'seat');
});

test('preserves valid roomTopics and person when Unity sets hasRoomTopics and hasPerson', () => {
  const inRoom = normalizePlazaHostHudState({
    panel: 'RoomTopics',
    authenticated: false,
    nickname: 'ゲスト',
    roomId: 'cafe',
    roomName: '交流カフェ',
    roomCount: 2,
    participantCount: 2,
    roomCounts: {learn: 0, story: 0, cafe: 2, hobby: 0},
    guide: {active: false, label: '', arrow: '', distance: 0},
    prompt: {kind: '', title: '', sub: '', button: '', accent: '#2563eb', dismissible: false},
    toastText: '入室しました',
    toastSeq: 2,
    profile: {authenticated: false, name: 'ゲスト', teaches: [], learns: []},
    person: {name: 'さくら', ageBadge: 'シニア', bio: '園芸が好きです', teaches: ['園芸'], learns: ['スマホ'], quals: []},
    hasPerson: true,
    connectSuggestions: [{index: 0, name: 'さくら', ageBadge: 'シニア', reason: '「園芸」を教えられます'}],
    roomTopics: {
      roomId: 'cafe',
      roomName: '交流カフェ',
      accent: '#b64409',
      index: 1,
      topics: [
        {id: 'cafe-1', title: '最近の小さな楽しみ', prompt: '教えてください', hints: ['朝のコーヒー']},
        {id: 'cafe-2', title: '好きなお茶や飲み物', prompt: 'おすすめは？', hints: ['緑茶', '紅茶']},
      ],
    },
    hasRoomTopics: true,
    lookSensitivity: 1,
    userScale: 1.35,
  });

  assert.ok(inRoom);
  assert.equal(inRoom.roomId, 'cafe');
  assert.equal(inRoom.person?.name, 'さくら');
  assert.equal(inRoom.roomTopics?.roomId, 'cafe');
  assert.equal(inRoom.roomTopics?.index, 1);
  assert.equal(inRoom.roomTopics?.topics.length, 2);
  assert.equal(inRoom.connectSuggestions.length, 1);
});

test('rejects unknown panel names or non-object payloads', () => {
  assert.equal(normalizePlazaHostHudState(null), null);
  assert.equal(normalizePlazaHostHudState({panel: 'UnknownPanel'}), null);
});
