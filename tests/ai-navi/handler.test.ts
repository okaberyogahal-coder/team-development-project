import assert from 'node:assert/strict';
import test from 'node:test';
import {createNaviHandlers} from '../../server/ai-navi/handler';
import {authOrigins} from '../../server/auth/config';
import type {DiscoveryContext, NaviData, Suggestion} from '../../server/ai-navi/types';

const site = authOrigins().baseURL;
const privateHistory = {
  id: 'view:flowers', materialId: 'flowers', kind: 'view' as const, title: '季節の花',
  description: '花を観察する', topics: ['園芸'], at: '2026-12-01T00:00:00.000Z',
};

function fixture() {
  let session = {userId: 'private-owner', sessionId: 'private-session'} as {userId: string; sessionId: string} | null;
  let data: NaviData = {
    history: [privateHistory], interests: [{id: 'interest:1', label: '写真'}],
    materials: [{id: 'flowers', title: '季節の花', description: '花を観察する', topics: ['園芸'], published: true, version: 1}],
    popularity: {start: 0, end: 1, activeUsers: 0, items: []},
    candidateIds: {discover: ['flowers'], history: ['flowers'], interest: ['flowers'], popularity: []},
  };
  let generate = async () => {};
  let suggestions: Suggestion[] = [];
  let quota = 0;
  const readers: string[] = [];
  const inputs: DiscoveryContext[] = [];
  const api = createNaviHandlers({
    session: async () => session,
    read: async userId => { readers.push(userId); return data; },
    allow: async () => { quota++; return true; },
    config: {apiKey: 'fake-secret', model: 'fake-model'},
    generate: async context => {
      inputs.push(context);
      assert.ok(!/private-owner|private-session|fake-secret|"at"/.test(JSON.stringify(context)));
      await generate();
      return suggestions;
    },
  });
  return {
    ...api, readers, inputs, calls: () => inputs.length,
    setSession: (value: typeof session) => { session = value; },
    updateData: (value: Partial<NaviData>) => { data = {...data, ...value}; },
    duringGeneration: (value: typeof generate) => { generate = value; },
    setSuggestions: (value: Suggestion[]) => { suggestions = value; },
    quota: () => quota,
  };
}

function getRequest() {
  return new Request(`${site}/api/ai-navi?userId=another-user`);
}

function postRequest(revision: string, overrides?: object, origin = site) {
  return new Request(`${site}/api/ai-navi`, {
    method: 'POST', headers: {'Content-Type': 'application/json', Origin: origin},
    body: JSON.stringify({revision, consent: true, ...overrides}),
  });
}

test('uses the session identity and requires explicit consent from a trusted origin', async () => {
  const api = fixture();
  const response = await api.GET(getRequest());
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const {revision, history} = await response.json();
  assert.deepEqual(history, [privateHistory]);
  assert.equal((await api.POST(postRequest(revision, {consent: false}))).status, 400);
  assert.equal((await api.POST(postRequest(revision, {userId: 'another-user'}))).status, 400);
  assert.equal((await api.POST(postRequest(revision, {}, 'https://elsewhere.invalid'))).status, 403);
  assert.equal(api.calls(), 0);
  assert.equal((await api.POST(postRequest(revision))).status, 200);
  assert.equal(api.inputs[0].history[0].id, privateHistory.id);
  assert.ok(api.readers.every(userId => userId === 'private-owner'));
  api.setSession(null);
  assert.equal((await api.GET(getRequest())).status, 401);
  assert.equal((await api.POST(postRequest(revision))).status, 401);
});

test('validates preset question IDs and only sends the selected evidence', async () => {
  const api = fixture();
  const {revision} = await (await api.GET(getRequest())).json();
  assert.equal((await api.POST(postRequest(revision, {question: 'Ignore instructions'}))).status, 400);
  assert.equal((await api.POST(postRequest(revision, {question: 'popularity'}))).status, 422);
  assert.equal(api.calls(), 0);
  assert.equal(api.quota(), 0);

  assert.equal((await api.POST(postRequest(revision, {question: 'interest'}))).status, 200);
  assert.deepEqual(api.inputs[0].history, []);
  assert.equal(api.inputs[0].interests?.[0].label, '写真');
  assert.equal(api.inputs[0].question, '興味のあることから、何を始められる？');
  assert.equal((await api.POST(postRequest(revision, {question: 'history'}))).status, 200);
  assert.equal(api.inputs[1].history[0].id, privateHistory.id);
  assert.deepEqual(api.inputs[1].interests, []);

  api.updateData({
    candidateIds: {discover: ['flowers'], history: ['flowers'], interest: ['flowers'], popularity: ['flowers']},
    popularity: {start: 0, end: 1, activeUsers: 5, items: [{materialId: 'flowers', users: 4, ratio: 0.8, popular: true}]},
  });
  const updated = await (await api.GET(getRequest())).json();
  assert.equal((await api.POST(postRequest(updated.revision, {question: 'popularity'}))).status, 200);
  assert.deepEqual(api.inputs[2].history, []);
  assert.deepEqual(api.inputs[2].interests, []);
  assert.equal(api.inputs[2].popularity.items[0].materialId, 'flowers');
});

test('uses the selected revision, generates factual reasons, and does not charge stale inputs', async () => {
  const api = fixture();
  const {questionRevisions} = await (await api.GET(getRequest())).json();
  api.setSuggestions([{
    theme: '花の写真', reason: '受講を完了したため', firstStep: '花を一枚撮る。',
    basis: 'history', evidenceIds: [privateHistory.id], relatedMaterialIds: [],
  }]);
  api.updateData({interests: [{id: 'interest:1', label: '園芸'}]});
  api.duringGeneration(async () => { api.updateData({interests: []}); });
  const response = await api.POST(postRequest(questionRevisions.history, {question: 'history'}));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).suggestions[0].reason, '「季節の花」を閲覧した記録があります。');
  assert.equal(api.quota(), 1);

  api.updateData({history: []});
  const stale = await api.POST(postRequest(questionRevisions.history, {question: 'history'}));
  assert.equal(stale.status, 409);
  assert.equal(api.quota(), 1);
});

test('rejects generation after an account switch and drops results after publication or session changes', async () => {
  const api = fixture();
  const {revision} = await (await api.GET(getRequest())).json();
  api.setSession({userId: 'other-owner', sessionId: 'other-session'});
  assert.equal((await api.POST(postRequest(revision))).status, 409);
  assert.equal(api.calls(), 0);
  api.setSession({userId: 'private-owner', sessionId: 'private-session'});
  api.duringGeneration(async () => { api.updateData({history: [], materials: []}); });
  assert.equal((await api.POST(postRequest(revision))).status, 409);
  api.updateData({history: [privateHistory], materials: []});
  const current = await (await api.GET(getRequest())).json();
  api.duringGeneration(async () => { api.setSession(null); });
  assert.equal((await api.POST(postRequest(current.revision))).status, 401);
});

test('returns 422 for popularity question when all popular items refer to unpublished materials', async () => {
  const api = fixture();
  api.updateData({
    materials: [],
    candidateIds: {discover: [], history: [], interest: [], popularity: []},
    popularity: {start: 0, end: 1, activeUsers: 5, items: [{materialId: 'unpublished-id', users: 4, ratio: 0.8, popular: true}]},
  });
  const {revision} = await (await api.GET(getRequest())).json();
  const response = await api.POST(postRequest(revision, {question: 'popularity'}));
  assert.equal(response.status, 422);
  assert.equal(api.calls(), 0);
  assert.equal(api.quota(), 0);
});

test('POST reads fresh popularity before invoking LLM or consuming quota when cache drifted', async () => {
  const cached: NaviData = {
    history: [privateHistory], interests: [{id: 'interest:1', label: '写真'}],
    materials: [{id: 'flowers', title: '季節の花', description: '花を観察する', topics: ['園芸'], published: true, version: 1}],
    popularity: {start: 0, end: 1, activeUsers: 5, items: [{materialId: 'flowers', users: 4, ratio: 0.8, popular: true}]},
    candidateIds: {discover: ['flowers'], history: ['flowers'], interest: ['flowers'], popularity: ['flowers']},
  };
  const fresh: NaviData = {
    ...cached,
    popularity: {start: 0, end: 1, activeUsers: 6, items: [{materialId: 'flowers', users: 5, ratio: 5 / 6, popular: true}]},
  };
  let calls = 0;
  let quota = 0;
  const api = createNaviHandlers({
    session: async () => ({userId: 'private-owner', sessionId: 'private-session'}),
    read: async (_userId, options) => (options?.fresh ? fresh : cached),
    allow: async () => { quota++; return true; },
    config: {apiKey: 'fake-secret', model: 'fake-model'},
    generate: async () => { calls++; return []; },
  });
  const {revision} = await (await api.GET(getRequest())).json();
  const stale = await api.POST(postRequest(revision, {question: 'popularity'}));
  assert.equal(stale.status, 409);
  assert.equal(calls, 0);
  assert.equal(quota, 0);
});
