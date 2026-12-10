import assert from 'node:assert/strict';
import test from 'node:test';
import {getMaterialRange, MaterialError, readMaterialFile} from '../../server/materials/validation';

function mp4Box(type: string, payloadLength = 0) {
  const size = 8 + payloadLength;
  const buf = Buffer.alloc(size);
  buf.writeUInt32BE(size, 0);
  buf.write(type, 4, 4, 'latin1');
  return buf;
}

test('getMaterialRange falls back to full 200 on multi-range headers and parses valid single ranges', () => {
  assert.equal(getMaterialRange(null, 1000), null);
  assert.equal(getMaterialRange('bytes=0-100, 200-300', 1000), null);
  assert.deepEqual(getMaterialRange('  bytes=10-20  ', 1000), {start: 10, end: 20});
  assert.deepEqual(getMaterialRange('bytes=900-2000', 1000), {start: 900, end: 999});
  assert.equal(getMaterialRange('bytes=2000-3000', 1000), false);
});

test('readMaterialFile validates normal MP4s and rejects excessive MP4 box counts quickly', async () => {
  const validBytes = Buffer.concat([mp4Box('ftyp', 8), mp4Box('moov', 4), mp4Box('mdat', 4)]);
  const validReq = new Request('http://localhost/api/materials/id/file', {
    method: 'PUT',
    headers: {'Content-Type': 'video/mp4', 'Content-Length': String(validBytes.length)},
    body: validBytes,
  });
  const staged = await readMaterialFile(validReq, 'VIDEO');
  try {
    assert.equal(staged.size, validBytes.length);
  } finally {
    await staged.cleanup();
  }

  const manyBoxes = [mp4Box('ftyp', 8)];
  for (let i = 0; i < 600; i++) manyBoxes.push(mp4Box('free', 0));
  manyBoxes.push(mp4Box('moov', 4), mp4Box('mdat', 4));
  const crafted = Buffer.concat(manyBoxes);
  const craftedReq = new Request('http://localhost/api/materials/id/file', {
    method: 'PUT',
    headers: {'Content-Type': 'video/mp4', 'Content-Length': String(crafted.length)},
    body: crafted,
  });
  await assert.rejects(
    () => readMaterialFile(craftedReq, 'VIDEO'),
    error => error instanceof MaterialError && error.status === 415,
  );
});
