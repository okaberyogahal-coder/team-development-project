import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLAZA_SPEECH_MAX_LENGTH,
  readClientWorldMessage,
  sanitizePlazaSpeech,
} from '../../shared/plaza-world';

test('sanitizePlazaSpeech normalizes whitespace, strips control/bidi chars, and enforces length', () => {
  assert.equal(sanitizePlazaSpeech('  こんにちは！\n今日は いい天気  '), 'こんにちは！ 今日は いい天気');
  assert.equal(sanitizePlazaSpeech('hello\u202Eworld\u200B!'), 'hello world !');
  assert.equal(sanitizePlazaSpeech('   \t\r\n  '), null);
  assert.equal(sanitizePlazaSpeech(''), null);
  assert.equal(sanitizePlazaSpeech(123), null);

  const exact = 'あ'.repeat(PLAZA_SPEECH_MAX_LENGTH);
  assert.equal(sanitizePlazaSpeech(exact), exact);
  assert.equal(sanitizePlazaSpeech('あ'.repeat(PLAZA_SPEECH_MAX_LENGTH + 1)), null);
});

test('readClientWorldMessage parses valid speech messages and rejects invalid ones', () => {
  assert.deepEqual(readClientWorldMessage({type: 'speech', text: ' よろしく！ '}), {
    type: 'speech',
    text: 'よろしく！',
  });
  assert.equal(readClientWorldMessage({type: 'speech', text: '   '}), null);
  assert.equal(readClientWorldMessage({type: 'speech', text: 'x'.repeat(PLAZA_SPEECH_MAX_LENGTH + 1)}), null);
});
