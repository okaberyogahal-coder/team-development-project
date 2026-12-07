import {createReadStream} from 'node:fs';
import {mkdir, unlink, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {Readable} from 'node:stream';
import {MaterialError} from './validation';

type ByteRange = {start: number; end: number};
type MaterialStorage = {
  put(key: string, bytes: Buffer, mime: string): Promise<void>;
  remove(key: string): Promise<void>;
  open(key: string, range: ByteRange | null, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>;
};

function keyParts(key: string) {
  const parts = key.split('/');
  if (parts.some(part => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part))) {
    throw new MaterialError(503, 'ファイルの保存先を確認できませんでした。');
  }
  return parts;
}

function localStorage(root: string): MaterialStorage {
  const directory = resolve(root);
  const file = (key: string) => join(directory, ...keyParts(key));
  return {
    async put(key, bytes) {
      const path = file(key);
      await mkdir(dirname(path), {recursive: true});
      await writeFile(path, bytes, {flag: 'wx', mode: 0o600});
    },
    async remove(key) {
      await unlink(file(key)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    },
    async open(key, range, signal) {
      const stream = createReadStream(file(key), {...range, signal});
      await new Promise<void>((done, fail) => { stream.once('open', () => done()); stream.once('error', fail); });
      return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
    },
  };
}

function supabaseStorage(origin: string, bucket: string, token: string): MaterialStorage {
  const credentials = {apikey: token, Authorization: `Bearer ${token}`};
  const base = new URL('/storage/v1/object/', origin);
  const bucketPath = encodeURIComponent(bucket);
  const url = (key: string, prefix = '') => new URL(`${prefix}${bucketPath}/${keyParts(key).map(encodeURIComponent).join('/')}`, base);
  return {
    async put(key, bytes, mime) {
      const response = await fetch(url(key), {
        method: 'POST', headers: {...credentials, 'Content-Type': mime}, body: bytes as Buffer<ArrayBuffer>,
        redirect: 'error', signal: AbortSignal.timeout(120_000),
      });
      await response.body?.cancel();
      if (!response.ok) throw new MaterialError(503, 'ファイルを保存できませんでした。もう一度お試しください。');
    },
    async remove(key) {
      const response = await fetch(new URL(bucketPath, base), {
        method: 'DELETE', headers: {...credentials, 'Content-Type': 'application/json'},
        body: JSON.stringify({prefixes: [key]}), redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error('Material storage cleanup failed');
    },
    async open(key, range, signal) {
      const headers = new Headers(credentials);
      if (range) headers.set('Range', `bytes=${range.start}-${range.end}`);
      const response = await fetch(url(key, 'authenticated/'), {headers, cache: 'no-store', redirect: 'error', signal});
      if (response.status !== (range ? 206 : 200) || !response.body) {
        await response.body?.cancel();
        throw new MaterialError(response.status === 404 ? 404 : 503, 'ファイルを開けませんでした。');
      }
      return response.body;
    },
  };
}

export function getMaterialStorage(): MaterialStorage {
  const {MATERIAL_SUPABASE_URL: origin, MATERIAL_SUPABASE_BUCKET: bucket, MATERIAL_SUPABASE_SERVICE_ROLE_KEY: token,
    MATERIAL_STORAGE_DIR: directory, DATABASE_URL: database} = process.env;
  if (origin && bucket && token) return supabaseStorage(origin, bucket, token);
  // A shared database must never publish a reference to a file on one developer's machine.
  const localDatabase = database && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(database).hostname);
  if (!origin && !bucket && !token && localDatabase && process.env.NODE_ENV !== 'production') {
    return localStorage(directory || 'data/material-uploads');
  }
  throw new MaterialError(503, 'ファイルの保存先を利用できません。');
}
