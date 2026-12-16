import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPlazaEmoteId,
  PLAZA_EMOTES,
  readClientWorldMessage,
} from '../../shared/plaza-world';

test('isPlazaEmoteId accepts only the four supported emotes', () => {
  for (const emote of PLAZA_EMOTES) {
    assert.equal(isPlazaEmoteId(emote), true);
  }
  assert.equal(isPlazaEmoteId('dance'), false);
  assert.equal(isPlazaEmoteId(''), false);
  assert.equal(isPlazaEmoteId(null), false);
  assert.equal(isPlazaEmoteId(123), false);
});

test('readClientWorldMessage parses valid emote messages and rejects invalid ones', () => {
  assert.deepEqual(readClientWorldMessage({type: 'emote', emote: 'wave'}), {type: 'emote', emote: 'wave'});
  assert.deepEqual(readClientWorldMessage({type: 'emote', emote: 'clap'}), {type: 'emote', emote: 'clap'});
  assert.deepEqual(readClientWorldMessage({type: 'emote', emote: 'cheer'}), {type: 'emote', emote: 'cheer'});
  assert.deepEqual(readClientWorldMessage({type: 'emote', emote: 'bow'}), {type: 'emote', emote: 'bow'});

  assert.equal(readClientWorldMessage({type: 'emote', emote: 'backflip'}), null);
  assert.equal(readClientWorldMessage({type: 'emote'}), null);
});
