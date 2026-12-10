import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rm, utimes, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync} from 'node:zlib';
import {createUnityAssetHandler} from '../../server/static/unity-assets';

test('serves pre-compressed Unity build assets with caching, 304, HEAD, and stale fallback', async () => {
  const root = await mkdtemp(join(tmpdir(), 'melife-unity-assets-'));
  const futureBuild = join(root, 'unity', 'FutureCity', 'Build');
  const v3Build = join(root, 'unity', 'AvatarV3Unified20261104', 'Build');
  await mkdir(futureBuild, {recursive: true});
  await mkdir(v3Build, {recursive: true});

  const payload = Buffer.from('unity-wasm-binary-payload-'.repeat(200));
  const wasmPath = join(futureBuild, 'FutureCity.wasm');
  await writeFile(wasmPath, payload);
  await writeFile(`${wasmPath}.br`, brotliCompressSync(payload));
  await writeFile(`${wasmPath}.gz`, gzipSync(payload));
  await writeFile(join(v3Build, 'AvatarV3Unified20261104.data'), payload);
  await writeFile(join(v3Build, 'AvatarV3Unified20261104.loader.js'), Buffer.from('window.createUnityInstance=function(){};'));

  const handler = createUnityAssetHandler(root);
  const server = createServer((req, res) => {
    void handler(req, res).then(handled => {
      if (!handled) {
        res.statusCode = 404;
        res.end('fallthrough');
      }
    });
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Brotli negotiation + Content-Type + ETag + 304
    const brRes = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'gzip, deflate, br'},
    });
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers.get('content-encoding'), 'br');
    assert.equal(brRes.headers.get('content-type'), 'application/wasm');
    assert.match(brRes.headers.get('cache-control') || '', /max-age=300/);
    const etag = brRes.headers.get('etag');
    assert.ok(etag);
    const brBytes = Buffer.from(await brRes.arrayBuffer());
    // Node fetch auto-decompresses when content-encoding is set, or returns raw if not; check matches payload.
    assert.deepEqual(brBytes.equals(payload) ? brBytes : brotliDecompressSync(brBytes), payload);

    const notModified = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'br', 'If-None-Match': etag},
    });
    assert.equal(notModified.status, 304);

    const weakNotModified = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'br', 'If-None-Match': `W/${etag}`},
    });
    assert.equal(weakNotModified.status, 304);

    // 1b. If-Modified-Since revalidation (used by Unity loader UnityCache)
    const lastModified = brRes.headers.get('last-modified');
    assert.ok(lastModified);
    const imsNotModified = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'br', 'If-Modified-Since': lastModified, 'Cache-Control': 'no-cache'},
    });
    assert.equal(imsNotModified.status, 304);

    const imsOlder = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'br', 'If-Modified-Since': new Date(0).toUTCString()},
    });
    assert.equal(imsOlder.status, 200);

    // 1c. Version query parameter enables immutable long-term caching on unversioned build dir
    const versionedFuture = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm?v=abc123def4`, {
      headers: {'Accept-Encoding': 'br'},
    });
    assert.equal(versionedFuture.status, 200);
    assert.equal(versionedFuture.headers.get('cache-control'), 'public, max-age=31536000, immutable');

    // 2. Gzip negotiation
    const gzRes = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'gzip'},
    });
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers.get('content-encoding'), 'gzip');
    const gzBytes = Buffer.from(await gzRes.arrayBuffer());
    assert.deepEqual(gzBytes.equals(payload) ? gzBytes : gunzipSync(gzBytes), payload);

    // 3. HEAD returns empty body with headers
    const headRes = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      method: 'HEAD',
      headers: {'Accept-Encoding': 'br'},
    });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-encoding'), 'br');
    assert.equal((await headRes.arrayBuffer()).byteLength, 0);

    // 4. Versioned build gets immutable long-term caching on data/wasm, while unversioned loader.js stays short-lived
    const v3Res = await fetch(`${base}/unity/AvatarV3Unified20261104/Build/AvatarV3Unified20261104.data`, {
      headers: {'Accept-Encoding': 'identity'},
    });
    assert.equal(v3Res.status, 200);
    assert.equal(v3Res.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(v3Res.headers.get('content-encoding'), null);

    const v3LoaderUnversioned = await fetch(`${base}/unity/AvatarV3Unified20261104/Build/AvatarV3Unified20261104.loader.js`);
    assert.equal(v3LoaderUnversioned.status, 200);
    assert.match(v3LoaderUnversioned.headers.get('cache-control') || '', /max-age=300/);

    const v3LoaderVersioned = await fetch(`${base}/unity/AvatarV3Unified20261104/Build/AvatarV3Unified20261104.loader.js?v=abc123def4`);
    assert.equal(v3LoaderVersioned.status, 200);
    assert.equal(v3LoaderVersioned.headers.get('cache-control'), 'public, max-age=31536000, immutable');

    // 5. Stale .br/.gz automatically falls back to raw file when source is newer
    const futureTime = new Date(Date.now() + 60_000);
    await utimes(wasmPath, futureTime, futureTime);
    const staleRes = await fetch(`${base}/unity/FutureCity/Build/FutureCity.wasm`, {
      headers: {'Accept-Encoding': 'br, gzip'},
    });
    assert.equal(staleRes.status, 200);
    assert.equal(staleRes.headers.get('content-encoding'), null);

    // 6. Traversal and non-Build paths fall through to Next.js
    const traversal = await fetch(`${base}/unity/FutureCity/Build/..%2Findex.html`);
    assert.equal(traversal.status, 404);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(root, {recursive: true, force: true});
  }
});
