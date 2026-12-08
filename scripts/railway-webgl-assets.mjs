import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, stat, utimes } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

const manifest = JSON.parse(await readFile(new URL('./railway-webgl-assets.json', import.meta.url), 'utf8'));
const {
  WEBGL_BUCKET,
  WEBGL_ENDPOINT,
  WEBGL_REGION,
  WEBGL_ACCESS_KEY_ID,
  WEBGL_SECRET_ACCESS_KEY,
} = process.env;

if (!WEBGL_BUCKET || !WEBGL_ENDPOINT || !WEBGL_REGION || !WEBGL_ACCESS_KEY_ID || !WEBGL_SECRET_ACCESS_KEY) {
  throw new Error('Railway WebGL bucket variables are missing.');
}

const client = new S3Client({
  endpoint: WEBGL_ENDPOINT,
  region: WEBGL_REGION,
  credentials: { accessKeyId: WEBGL_ACCESS_KEY_ID, secretAccessKey: WEBGL_SECRET_ACCESS_KEY },
  responseChecksumValidation: 'WHEN_REQUIRED',
});

const gitLfsRoot = 'https://media.githubusercontent.com/media/okaberyogahal-coder/team-development-project/65689deaa031093ad1d849cd8eb41a0f62813ed4/';
const concurrency = 3;

async function fileMatches(asset) {
  try {
    const info = await stat(asset.path);
    if (!info.isFile() || info.size !== asset.size) return false;
    const hash = createHash('sha256');
    await new Promise((resolve, reject) => {
      const stream = createReadStream(asset.path);
      stream.on('data', chunk => hash.update(chunk));
      stream.on('end', resolve);
      stream.on('error', reject);
    });
    return hash.digest('hex') === asset.sha256;
  } catch {
    return false;
  }
}

async function openAsset(asset) {
  if (asset.source === 'github') {
    const response = await fetch(new URL(asset.path, gitLfsRoot), { signal: AbortSignal.timeout(180000) });
    if (!response.ok || !response.body) throw new Error('Git LFS could not serve ' + asset.path + ' (HTTP ' + response.status + ').');
    return Readable.fromWeb(response.body);
  }
  const compressed = asset.source === 'gzip';
  const object = await client.send(new GetObjectCommand({
    Bucket: WEBGL_BUCKET,
    Key: (compressed ? 'gzip/' : 'sha256/') + asset.sha256,
  }));
  if (object.ContentLength !== (compressed ? asset.encodedSize : asset.size)) {
    object.Body?.destroy();
    throw new Error('Unexpected stored byte count for ' + asset.path);
  }
  return object.Body;
}

async function download(asset) {
  if (!/^public\/unity\/[A-Za-z0-9]+\/Build\/[A-Za-z0-9]+\.(wasm|data)$/.test(asset.path)) {
    throw new Error('Invalid WebGL asset path: ' + asset.path);
  }
  await mkdir(dirname(asset.path), { recursive: true });
  if (await fileMatches(asset)) {
    console.log('Cached ' + asset.path + ' (' + asset.size + ' bytes)');
    return;
  }
  const temporary = asset.path + '.download';
  const gzTemporary = asset.path + '.gz.download';
  try {
    const body = await openAsset(asset);
    const hash = createHash('sha256');
    let bytes = 0;
    const checksum = new Transform({
      transform(chunk, _encoding, callback) {
        hash.update(chunk);
        bytes += chunk.length;
        callback(null, chunk);
      },
    });
    if (asset.source === 'gzip') {
      // Write the already-compressed bucket object directly to .gz, then gunzip locally.
      // Avoids stream-tee backpressure deadlocks and lets compress-unity.mjs skip re-gzipping.
      let gzBytes = 0;
      const countGz = new Transform({
        transform(chunk, _encoding, callback) {
          gzBytes += chunk.length;
          callback(null, chunk);
        },
      });
      await pipeline(body, countGz, createWriteStream(gzTemporary));
      if (gzBytes !== asset.encodedSize) {
        throw new Error('Compressed byte count mismatch for ' + asset.path);
      }
      await pipeline(createReadStream(gzTemporary), createGunzip(), checksum, createWriteStream(temporary));
      if (bytes !== asset.size || hash.digest('hex') !== asset.sha256) {
        throw new Error('Checksum mismatch for ' + asset.path);
      }
      await rename(temporary, asset.path);
      await rename(gzTemporary, asset.path + '.gz');
      // Ensure .gz mtime >= raw mtime so unity-assets.ts & compress-unity.mjs treat it as fresh.
      const now = new Date();
      await utimes(asset.path + '.gz', now, now);
    } else {
      await pipeline(body, checksum, createWriteStream(temporary));
      if (bytes !== asset.size || hash.digest('hex') !== asset.sha256) {
        throw new Error('Checksum mismatch for ' + asset.path);
      }
      await rename(temporary, asset.path);
    }
    console.log('Verified ' + asset.path + ' (' + asset.size + ' bytes)');
  } finally {
    await Promise.all([
      rm(temporary, { force: true }),
      rm(gzTemporary, { force: true }),
    ]);
  }
}

async function runPool(items, limit, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

try {
  // Deduplicate assets with identical SHA-256 (e.g. shared V3 WASM binary) so each object is downloaded once.
  const byHash = new Map();
  for (const asset of manifest) {
    const group = byHash.get(asset.sha256) ?? [];
    group.push(asset);
    byHash.set(asset.sha256, group);
  }
  const groups = Array.from(byHash.values());
  await runPool(groups, concurrency, async ([primary, ...duplicates]) => {
    await download(primary);
    for (const copy of duplicates) {
      await mkdir(dirname(copy.path), { recursive: true });
      await copyFile(primary.path, copy.path);
      console.log('Copied ' + copy.path + ' from ' + primary.path + ' (' + copy.size + ' bytes)');
    }
  });
} finally {
  client.destroy();
}
