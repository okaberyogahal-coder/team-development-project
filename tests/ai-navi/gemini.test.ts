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
