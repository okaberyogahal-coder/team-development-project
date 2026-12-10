import {randomUUID} from 'node:crypto';
import {Prisma, type PrismaClient} from '../../generated/prisma/client';
import {materialFiles, type EditableMaterial, type MaterialKind} from '../../shared/materials';
import {invalidateNaviPopularityCache} from '../ai-navi/popularity-cache';
import {getMaterialStorage} from './storage';
import {MaterialError, parseMaterialChange, readMaterialFile} from './validation';

export const publishedMaterial = {
  status: 'PUBLISHED', deletedAt: null, media: {is: {status: 'READY'}},
} satisfies Prisma.LearningMaterialWhereInput;

export const materialFileSelect = {id: true, kind: true, status: true, mimeType: true, byteSize: true} satisfies Prisma.MediaAssetSelect;

const materialSelect = {
  id: true, title: true, description: true, category: true, kind: true, status: true, version: true,
  media: {select: {...materialFileSelect, storageKey: true}},
} satisfies Prisma.LearningMaterialSelect;

type MaterialFileRow = Prisma.MediaAssetGetPayload<{select: typeof materialFileSelect}>;
type MaterialRow = Prisma.LearningMaterialGetPayload<{select: typeof materialSelect}>;

export function readyMaterialFile(kind: MaterialKind, media: MaterialFileRow | null) {
  if (media?.status !== 'READY' || media.kind !== kind || media.mimeType !== materialFiles[kind].mime) return null;
  const size = Number(media.byteSize);
  return Number.isSafeInteger(size) && size > 0 ? {id: media.id, size} : null;
}

export function editableMaterial({media, ...material}: MaterialRow): EditableMaterial {
  return {...material, mediaId: readyMaterialFile(material.kind, media)?.id ?? null};
}

const missing = () => new MaterialError(404, '教材が見つかりません。');
const conflict = () => new MaterialError(409, '教材が更新されています。一覧から教材を開き直してください。');

export function readOwnedMaterial(db: PrismaClient, authorId: string, id: string) {
  return db.learningMaterial.findFirst({where: {id, authorId, deletedAt: null}, select: materialSelect});
}

export async function saveMaterial(db: PrismaClient, authorId: string, id: string, change: ReturnType<typeof parseMaterialChange>) {
  const previous = await readOwnedMaterial(db, authorId, id);
  if (change.version === 0) {
    if (change.action !== 'save') throw new MaterialError(409, '下書き保存とファイル送信を先に行ってください。');
    if (previous) return editableMaterial(previous);
    try {
      const {title, description, category, kind} = change;
      return editableMaterial(await db.learningMaterial.create({
        data: {id, authorId, title, description, category, kind}, select: materialSelect,
      }));
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const created = await readOwnedMaterial(db, authorId, id);
      if (!created) throw missing();
      return editableMaterial(created);
    }
  }
  if (!previous) {
    if (change.action === 'delete' && await db.learningMaterial.findFirst({where: {id, authorId, deletedAt: {not: null}}, select: {id: true}})) return null;
    throw missing();
  }
  if (previous.version !== change.version) throw conflict();
  const where = {id, authorId, version: previous.version, deletedAt: null};
  if (!('title' in change)) {
    const deleted = change.action === 'delete';
    const result = await db.learningMaterial.updateMany({where, data: {
      status: 'HIDDEN', ...(deleted ? {deletedAt: new Date()} : {}), version: {increment: 1},
    }});
    if (!result.count) {
      if (deleted && await db.learningMaterial.findFirst({where: {id, authorId, deletedAt: {not: null}}, select: {id: true}})) return null;
      throw conflict();
    }
    invalidateNaviPopularityCache();
    if (deleted) {
      if (previous.media?.storageKey) {
        try { void getMaterialStorage().remove(previous.media.storageKey).catch(() => {}); } catch { /* ignore */ }
      }
      return null;
    }
    return editableMaterial({...previous, status: 'HIDDEN', version: previous.version + 1});
  }

  const {title, description, category, kind} = change;
  const sameKind = previous.kind === kind;
  if (!sameKind && previous.status === 'PUBLISHED') {
    throw new MaterialError(409, '公開中の教材の種類を変えるには、先に非公開にしてください。');
  }
  if (change.action === 'publish' && (!sameKind || !editableMaterial(previous).mediaId)) {
    throw new MaterialError(409, 'ファイルの送信が完了してから公開してください。');
  }
  const status = change.action === 'publish' ? 'PUBLISHED' : previous.status;
  const result = await db.learningMaterial.updateMany({where, data: {
    title, description, category, kind, status, ...(!sameKind ? {mediaAssetId: null} : {}), version: {increment: 1},
  }});
  if (!result.count) throw conflict();
  if (!sameKind && previous.media?.storageKey) {
    try { void getMaterialStorage().remove(previous.media.storageKey).catch(() => {}); } catch { /* ignore */ }
  }
  if (status !== previous.status) invalidateNaviPopularityCache();
  return editableMaterial({...previous, title, description, category, kind, status,
    media: sameKind ? previous.media : null, version: previous.version + 1});
}

export async function attachMaterialFile(db: PrismaClient, authorId: string, id: string, version: number, request: Request) {
  const previous = await readOwnedMaterial(db, authorId, id);
  if (!previous) throw missing();
  if (previous.version !== version) throw conflict();
  const storage = getMaterialStorage();
  const staged = await readMaterialFile(request, previous.kind);
  const {mime, extension} = materialFiles[previous.kind];
  const mediaId = randomUUID();
  const key = `materials/${authorId}/${mediaId}.${extension}`;
  try {
    await storage.put(key, staged, mime, request.signal);
    if (request.signal.aborted) throw new MaterialError(499, 'ファイルの送信が中断されました。');
    const media = await db.$transaction(async tx => {
      const uploaded = await tx.mediaAsset.create({data: {
        id: mediaId, ownerId: authorId, storageKey: key, kind: previous.kind, mimeType: mime, byteSize: staged.size, status: 'READY',
      }, select: {...materialFileSelect, storageKey: true}});
      const result = await tx.learningMaterial.updateMany({where: {id, authorId, version, deletedAt: null}, data: {
        mediaAssetId: mediaId, version: {increment: 1},
      }});
      if (!result.count) throw conflict();
      return uploaded;
    });
    if (previous.media?.storageKey && previous.media.storageKey !== key) {
      void storage.remove(previous.media.storageKey).catch(() => {});
    }
    return editableMaterial({...previous, media, version: version + 1});
  } catch (error) {
    // A connection loss can mask a successful commit. Keep the file if the database cannot confirm its absence.
    try {
      if (!await db.mediaAsset.findUnique({where: {id: mediaId}, select: {id: true}})) await storage.remove(key);
    } catch (cleanupError) { console.error('Material upload cleanup failed', mediaId, cleanupError instanceof Error ? cleanupError.name : 'Error'); }
    throw error;
  } finally {
    await staged.cleanup();
  }
}
