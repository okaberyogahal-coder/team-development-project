import {createReadStream} from 'node:fs';
import {lstat} from 'node:fs/promises';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {extname, resolve, sep} from 'node:path';
import {pipeline} from 'node:stream/promises';

const UNITY_BUILD_PATH = /^\/unity\/([A-Za-z0-9_-]+)\/Build\/([A-Za-z0-9._-]+)$/;
const VERSIONED_BUILD_DIR = /20\d{6}/;
const VERSION_QUERY_VALUE = /^[A-Za-z0-9._-]{4,64}$/;

const CONTENT_TYPES: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.js': 'application/javascript; charset=utf-8',
};

function acceptEncodingMatches(header: string | undefined, encoding: 'br' | 'gzip'): boolean {
  if (!header) return false;
  const pattern = new RegExp(`(?:^|,)\\s*${encoding}(?:\\s*;\\s*q=([0-9.]+))?\\s*(?:,|$)`, 'i');
  const match = header.match(pattern);
  if (!match) return false;
  if (match[1] === undefined) return true;
  return Number.parseFloat(match[1]) > 0;
}

function stripWeakPrefix(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
}

function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === '*') return true;
  const target = stripWeakPrefix(etag);
  return ifNoneMatch.split(',').some(candidate => stripWeakPrefix(candidate) === target);
}

function notModifiedSince(ifModifiedSince: string | undefined, mtimeMs: number): boolean {
  if (!ifModifiedSince) return false;
  const parsed = Date.parse(ifModifiedSince);
  if (!Number.isFinite(parsed)) return false;
  return Math.floor(mtimeMs / 1000) * 1000 <= parsed;
}

async function statRegularFile(filePath: string) {
  try {
    const info = await lstat(filePath);
    return info.isFile() ? info : null;
  } catch {
    return null;
  }
}

export function createUnityAssetHandler(publicRoot = resolve(process.cwd(), 'public')) {
  const unityRoot = resolve(publicRoot, 'unity');
  const unityPrefix = unityRoot.endsWith(sep) ? unityRoot : unityRoot + sep;

  return async function tryServeUnityAsset(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;
    if (!request.url || !request.url.startsWith('/unity/')) return false;

    let pathname: string;
    let versionParam: string | null = null;
    try {
      const parsed = new URL(request.url, 'http://localhost');
      pathname = decodeURIComponent(parsed.pathname);
      versionParam = parsed.searchParams.get('v');
    } catch {
      return false;
    }

    const match = UNITY_BUILD_PATH.exec(pathname);
    if (!match) return false;
    const [, buildDir, fileName] = match;
    if (fileName.includes('..') || fileName.includes('\\') || fileName.includes('\0')) return false;

    const ext = extname(fileName).toLowerCase();
    const contentType = CONTENT_TYPES[ext];
    if (!contentType) return false;

    const rawPath = resolve(unityRoot, buildDir, 'Build', fileName);
    if (!rawPath.startsWith(unityPrefix)) return false;

    const rawStat = await statRegularFile(rawPath);
    if (!rawStat) return false;

    const acceptEncoding = typeof request.headers['accept-encoding'] === 'string'
      ? request.headers['accept-encoding']
      : undefined;

    let servedPath = rawPath;
    let servedStat = rawStat;
    let encoding: 'br' | 'gzip' | 'identity' = 'identity';

    if (acceptEncodingMatches(acceptEncoding, 'br')) {
      const brPath = `${rawPath}.br`;
      const brStat = await statRegularFile(brPath);
      if (brStat && brStat.size > 0 && brStat.mtimeMs >= rawStat.mtimeMs) {
        servedPath = brPath;
        servedStat = brStat;
        encoding = 'br';
      }
    }
    if (encoding === 'identity' && acceptEncodingMatches(acceptEncoding, 'gzip')) {
      const gzPath = `${rawPath}.gz`;
      const gzStat = await statRegularFile(gzPath);
      if (gzStat && gzStat.size > 0 && gzStat.mtimeMs >= rawStat.mtimeMs) {
        servedPath = gzPath;
        servedStat = gzStat;
        encoding = 'gzip';
      }
    }

    const etag = `"${servedStat.size.toString(16)}-${Math.trunc(servedStat.mtimeMs).toString(16)}-${encoding}"`;
    const isLoader = fileName.endsWith('.loader.js');
    const isImmutable = (versionParam !== null && VERSION_QUERY_VALUE.test(versionParam))
      || (!isLoader && VERSIONED_BUILD_DIR.test(buildDir));
    const cacheControl = isImmutable
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300, stale-while-revalidate=3600';

    response.setHeader('Content-Type', contentType);
    response.setHeader('Cache-Control', cacheControl);
    response.setHeader('ETag', etag);
    response.setHeader('Last-Modified', servedStat.mtime.toUTCString());
    response.setHeader('Vary', 'Accept-Encoding');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (encoding !== 'identity') response.setHeader('Content-Encoding', encoding);

    const ifNoneMatch = typeof request.headers['if-none-match'] === 'string'
      ? request.headers['if-none-match']
      : undefined;
    const ifModifiedSince = typeof request.headers['if-modified-since'] === 'string'
      ? request.headers['if-modified-since']
      : undefined;
    if (etagMatches(ifNoneMatch, etag) || (!ifNoneMatch && notModifiedSince(ifModifiedSince, servedStat.mtimeMs))) {
      response.statusCode = 304;
      response.end();
      return true;
    }

    response.setHeader('Content-Length', String(servedStat.size));
    response.statusCode = 200;
    if (request.method === 'HEAD') {
      response.end();
      return true;
    }

    const stream = createReadStream(servedPath);
    try {
      await pipeline(stream, response);
    } catch {
      stream.destroy();
      if (!response.headersSent) {
        response.removeHeader('Content-Encoding');
        response.removeHeader('Content-Length');
        response.removeHeader('ETag');
        response.removeHeader('Last-Modified');
        response.removeHeader('Cache-Control');
        response.setHeader('Content-Type', 'text/plain; charset=utf-8');
        response.statusCode = 500;
        response.end('Internal Server Error');
      } else if (!response.writableEnded) {
        response.destroy();
      }
    }
    return true;
  };
}
