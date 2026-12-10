import {constants as fsConstants, createReadStream} from 'node:fs';
import {copyFile, mkdir, unlink, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {Readable} from 'node:stream';
import {MaterialError} from './validation';

type ByteRange = {start: number; end: number};
type MaterialUploadSource = Buffer | {filePath: string; size: number};
type MaterialStorage = {
  put(key: string, source: MaterialUploadSource, mime: string, signal?: AbortSignal): Promise<void>;
  remove(key: string): Promise<void>;
  open(key: string, range: ByteRange | null, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>;
  signReadUrl?(key: string, expiresInSeconds: number, signal: AbortSignal): Promise<string | null>;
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
    async put(key, source) {
      const path = file(key);
      await mkdir(dirname(path), {recursive: true});
      if (Buffer.isBuffer(source)) {
        await writeFile(path, source, {flag: 'wx', mode: 0o600});
      } else {
        await copyFile(source.filePath, path, fsConstants.COPYFILE_EXCL);
      }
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
    async put(key, source, mime, signal) {
      const isBuffer = Buffer.isBuffer(source);
      const fileStream = isBuffer ? null : createReadStream(source.filePath);
      try {
        const body = isBuffer
          ? (source as Buffer<ArrayBuffer>)
          : (Readable.toWeb(fileStream!) as unknown as BodyInit);
        const timeoutSignal = AbortSignal.timeout(120_000);
        const requestInit: RequestInit & {duplex?: 'half'} = {
          method: 'POST',
          headers: {
            ...credentials,
            'Content-Type': mime,
            'Content-Length': String(isBuffer ? source.length : source.size),
          },
          body,
          redirect: 'error',
          signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
        };
        if (!isBuffer) requestInit.duplex = 'half';
        const response = await fetch(url(key), requestInit);
        await response.body?.cancel();
        if (!response.ok) throw new MaterialError(503, 'ファイルを保存できませんでした。もう一度お試しください。');
      } finally {
        fileStream?.destroy();
      }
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
    async signReadUrl(key, expiresInSeconds, signal) {
      const response = await fetch(url(key, 'sign/'), {
        method: 'POST',
        headers: {...credentials, 'Content-Type': 'application/json'},
        body: JSON.stringify({expiresIn: expiresInSeconds}),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      const data = await response.json().catch(() => null) as {signedURL?: string} | null;
      if (!data?.signedURL || typeof data.signedURL !== 'string') return null;
      const path = data.signedURL.startsWith('/storage/v1/')
        ? data.signedURL
        : `/storage/v1${data.signedURL.startsWith('/') ? '' : '/'}${data.signedURL}`;
      return new URL(path, origin).toString();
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
