import {materialFiles, materialIdPattern} from '../../../../../shared/materials';
import {allowAuthAttempt, authJson, checkOrigin} from '../../../../../server/auth/http';
import {getCurrentAccountIdentity} from '../../../../../server/auth/server';
import {getDatabase} from '../../../../../server/db/client';
import {getMaterialStorage} from '../../../../../server/materials/storage';
import {attachMaterialFile, materialFileSelect, publishedMaterial, readyMaterialFile} from '../../../../../server/materials/store';
import {getMaterialRange, MaterialError, readMaterialVersion} from '../../../../../server/materials/validation';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

const inFlightUploads = new Set<string>();
const maxConcurrentUploads = 3;

export async function PUT(request: Request, {params}: Context) {
  if (!checkOrigin(request)) return authJson({message: 'この操作を受け付けられません。'}, 403);
  let uploadOwner: string | null = null;
  try {
    const identity = await getCurrentAccountIdentity();
    if (!identity) return authJson({message: 'ログインしてからファイルを送信してください。'}, 401);
    const {id} = await params;
    if (!materialIdPattern.test(id)) return authJson({message: '教材が見つかりません。'}, 404);
    const version = readMaterialVersion(request.headers.get('x-material-version'));
    if (inFlightUploads.has(identity.userId) || inFlightUploads.size >= maxConcurrentUploads) {
      return authJson({message: '別のファイルを送信中です。少し待ってからもう一度お試しください。'}, 429, {'Retry-After': '10'});
    }
    inFlightUploads.add(identity.userId);
    uploadOwner = identity.userId;
    const database = getDatabase();
    if (!await allowAuthAttempt(database, 'material-upload', identity.userId, 8)) {
      return authJson({message: 'ファイルの送信回数が多いため、1分ほど待ってください。'}, 429);
    }
    return authJson(await attachMaterialFile(database, identity.userId, id, version, request));
  } catch (error) {
    if (error instanceof MaterialError) return authJson({message: error.message}, error.status);
    return authJson({message: 'ファイルを送信できませんでした。もう一度お試しください。'}, 503);
  } finally {
    if (uploadOwner) inFlightUploads.delete(uploadOwner);
  }
}

function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === '*') return true;
  const stripWeak = (value: string) => value.trim().replace(/^W\//, '');
  const target = stripWeak(etag);
  return ifNoneMatch.split(',').some(candidate => stripWeak(candidate) === target);
}

export async function GET(request: Request, {params}: Context) {
  try {
    const identity = await getCurrentAccountIdentity();
    if (!identity) return authJson({message: 'ログインしてから教材を開いてください。'}, 401);
    const {id} = await params;
    const mediaId = new URL(request.url).searchParams.get('asset');
    if (!materialIdPattern.test(id) || !mediaId || !materialIdPattern.test(mediaId)) {
      return authJson({message: 'ファイルが見つかりません。'}, 404);
    }
    const stored = await getDatabase().learningMaterial.findFirst({
      where: {id, deletedAt: null, mediaAssetId: mediaId, OR: [{authorId: identity.userId}, publishedMaterial]},
      select: {kind: true, media: {select: {...materialFileSelect, storageKey: true}}},
    });
    const media = stored?.media;
    const file = stored && readyMaterialFile(stored.kind, stored.media);
    if (!stored || !media || !file) {
      return authJson({message: 'ファイルが見つかりません。'}, 404);
    }
    const storage = getMaterialStorage();
    // Stream videos directly from Supabase Storage CDN via signed URLs so seeks do not hit Railway/DB.
    // Use a 60-minute TTL so long lessons or study pauses do not expire mid-playback while browsers cache the 302 target.
    if (stored.kind === 'VIDEO' && request.method === 'GET' && storage.signReadUrl) {
      const signedUrl = await storage.signReadUrl(media.storageKey, 3600, request.signal).catch(() => null);
      if (signedUrl) {
        return new Response(null, {
          status: 302,
          headers: {
            Location: signedUrl,
            'Cache-Control': 'private, no-store',
            Vary: 'Cookie',
            'Cross-Origin-Resource-Policy': 'same-origin',
          },
        });
      }
    }
    const {mime, extension} = materialFiles[stored.kind];
    const {size} = file;
    const range = getMaterialRange(request.headers.get('range'), size);
    if (range === false) return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${size}`, 'Cache-Control': 'no-store'}});
    const etag = `"media-${file.id}"`;
    const csp = stored.kind === 'DOCUMENT'
      ? "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox allow-downloads"
      : "default-src 'none'; media-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
    if (!range && etagMatches(request.headers.get('if-none-match'), etag)) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'private, no-cache',
          Vary: 'Cookie',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': csp,
        },
      });
    }
    const headers = new Headers({
      'Content-Type': mime,
      'Content-Disposition': `inline; filename="material.${extension}"`,
      'Content-Length': String(range ? range.end - range.start + 1 : size),
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': 'private, no-cache',
      Vary: 'Cookie',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': csp,
    });
    if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    if (request.method === 'HEAD') return new Response(null, {status: range ? 206 : 200, headers});
    const body = await storage.open(media.storageKey, range, request.signal);
    return new Response(body, {status: range ? 206 : 200, headers});
  } catch (error) {
    if (error instanceof MaterialError) return authJson({message: error.message}, error.status);
    return authJson({message: 'ファイルを開けませんでした。'}, 503);
  }
}

export const HEAD = GET;
