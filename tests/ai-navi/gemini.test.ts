import assert from 'node:assert/strict';
import test from 'node:test';
import {createDemoContext} from '../../server/ai-navi/demo-data';
import {generateSuggestions} from '../../server/ai-navi/model';
import {readNaviModelConfig} from '../../server/ai-navi/model-config';

const config = {provider: 'gemini', model: 'gemini-3.5-flash-lite', apiKey: 'fixture-key'} as const;
const context = createDemoContext('photography', Date.UTC(2026, 9, 24));
const suggestion = {
  theme: '季節の花を撮る', reason: '写真と花の履歴から', firstStep: '窓辺で花を撮ってみる。',
  basis: 'history', evidenceIds: ['complete:natural-light'], relatedMaterialIds: [],
};
const reply = (value: unknown) => Response.json({
  candidates: [{finishReason: 'STOP', content: {parts: [
    {thought: true, text: 'discard this'}, {text: JSON.stringify({suggestions: [value]})},
  ]}}],
});

test('a Gemini key enables the demo and the account route defaults to OpenAI', () => {
  const env = {GEMINI_API_KEY: 'fixture-key', OPENAI_API_KEY: 'openai-fixture', OPENAI_MODEL: 'test-model'};
  assert.deepEqual(readNaviModelConfig('demo', env), config);
  assert.equal(readNaviModelConfig('account', env).provider, 'openai');
  assert.deepEqual(readNaviModelConfig('account', {...env, AI_NAVI_PROVIDER: 'gemini'}), config);
});

test('reads a distinct Gemini backup and uses it if the primary is unset', () => {
  const env = {AI_NAVI_PROVIDER: 'gemini', GEMINI_API_KEY: ' fixture-key ', GEMINI_API_KEY_BACKUP: ' backup-key '};
  for (const mode of ['account', 'demo'] as const) {
    assert.deepEqual(readNaviModelConfig(mode, env), {...config, backupApiKey: 'backup-key'});
    assert.deepEqual(readNaviModelConfig(mode, {...env, GEMINI_API_KEY: ' '}), {...config, apiKey: 'backup-key'});
    assert.deepEqual(readNaviModelConfig(mode, {...env, GEMINI_API_KEY_BACKUP: ' fixture-key '}), config);
  }
});

test('requests Gemini JSON Schema output and validates evidence locally', async () => {
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), 'fixture-key');
    const request = JSON.parse(String(init?.body));
    assert.equal(request.generationConfig.responseMimeType, 'application/json');
    assert.ok(request.generationConfig.responseJsonSchema.properties.suggestions);
    assert.ok(request.systemInstruction.parts[0].text);
    assert.deepEqual(JSON.parse(request.contents[0].parts[0].text), context);
    return reply(suggestion);
  };
  assert.deepEqual(await generateSuggestions(context, config, fetcher), [suggestion]);
  await assert.rejects(generateSuggestions(context, config, async () => reply({
    ...suggestion, evidenceIds: ['complete:flower-arrange'],
  })), {code: 'INVALID_OUTPUT'});
});

test('rejects Gemini blocked or truncated output and reports upstream quota limits', async () => {
  await assert.rejects(generateSuggestions(context, config, async () => Response.json({
    promptFeedback: {blockReason: 'SAFETY'},
  })), {code: 'REFUSED'});
  await assert.rejects(generateSuggestions(context, config, async () => Response.json({
    candidates: [{finishReason: 'MAX_TOKENS', content: {parts: [{text: '{"suggestions":[]}' }]}}],
  })), {code: 'INVALID_OUTPUT'});
  await assert.rejects(generateSuggestions(context, config, async () => new Response('secret body', {status: 429})), {
    code: 'UPSTREAM_LIMIT',
  });
});

test('retries Gemini once with the backup key on credential, billing, or quota errors', async () => {
  const primaryFailures = [
    new Response(null, {status: 401}),
    Response.json({error: {code: 402, status: 'RESOURCE_EXHAUSTED', message: 'Your prepayment credits are depleted.'}}, {status: 402}),
    new Response(null, {status: 429}),
    Response.json({error: {details: [{
      '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID',
    }]}}, {status: 400}),
    Response.json({error: {details: [{
      '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'BILLING_DISABLED',
    }]}}, {status: 403}),
    Response.json({error: {message: 'Your API key was reported as leaked. Please use another API key.'}}, {status: 403}),
  ];
  for (const failure of primaryFailures) {
    const requests: RequestInit[] = [];
    const result = await generateSuggestions(context, {...config, backupApiKey: 'backup-key'}, async (_url, init) => {
      requests.push(init!);
      return requests.length === 1 ? failure : reply(suggestion);
    });
    assert.deepEqual(result, [suggestion]);
    assert.deepEqual(requests.map(request => new Headers(request.headers).get('x-goog-api-key')), ['fixture-key', 'backup-key']);
    assert.equal(requests[0].body, requests[1].body);
    assert.equal(requests[0].signal, requests[1].signal);
  }
});

test('does not switch Gemini keys for a successful response, refusal, or unrelated request errors', async () => {
  const cases = [
    {response: reply(suggestion)},
    {response: Response.json({error: {message: 'Invalid generationConfig'}}, {status: 400}), code: 'UPSTREAM'},
    {response: Response.json({error: {message: 'Project is suspended'}}, {status: 403}), code: 'UPSTREAM'},
    {response: Response.json({promptFeedback: {blockReason: 'SAFETY'}}), code: 'REFUSED'},
  ];
  for (const {response, code} of cases) {
    const keys: (string | null)[] = [];
    const result = generateSuggestions(context, {...config, backupApiKey: 'backup-key'}, async (_url, init) => {
      keys.push(new Headers(init?.headers).get('x-goog-api-key'));
      return response;
    });
    if (code) await assert.rejects(result, {code});
    else assert.deepEqual(await result, [suggestion]);
    assert.deepEqual(keys, ['fixture-key']);
  }
});

test('reports the existing upstream error when both Gemini keys fail', async () => {
  for (const [status, code] of [[401, 'UPSTREAM'], [402, 'UPSTREAM'], [429, 'UPSTREAM_LIMIT']] as const) {
    const keys: (string | null)[] = [];
    await assert.rejects(generateSuggestions(context, {...config, backupApiKey: 'backup-key'}, async (_url, init) => {
      keys.push(new Headers(init?.headers).get('x-goog-api-key'));
      return new Response(null, {status});
    }), {code});
    assert.deepEqual(keys, ['fixture-key', 'backup-key']);
  }
});
