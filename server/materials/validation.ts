import {randomUUID} from 'node:crypto';
import {open, unlink, type FileHandle} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  materialCategories, materialDescriptionLimit, materialFiles, materialKinds, materialTitleLimit, type MaterialKind,
} from '../../shared/materials';

export class MaterialError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

function validVersion(version: unknown): version is number {
  return typeof version === 'number' && Number.isInteger(version) && version >= 0 && version < 2_147_483_647;
}

export function readMaterialVersion(value: string | null) {
  const version = value && /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
  if (!validVersion(version)) throw new MaterialError(400, '教材の版を確認できませんでした。画面を開き直してください。');
  return version;
}

function validText(value: unknown, label: string, limit: number) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > limit || text.includes('\0')) {
    throw new MaterialError(400, `${label}を1〜${limit}文字で入力してください。`);
  }
  return text;
}

type MaterialChange = {action: 'hide' | 'delete'; version: number} | {
  action: 'save' | 'publish'; version: number; title: string; description: string; category: string; kind: MaterialKind;
};

export function parseMaterialChange(value: unknown): MaterialChange {
  if (!value || typeof value !== 'object') throw new MaterialError(400, '保存内容を確認してください。');
  const body = value as Record<string, unknown>;
  if (!validVersion(body.version)) throw new MaterialError(400, '教材の版を確認できませんでした。');
  const {action, version} = body;
  if ((action === 'hide' || action === 'delete') && version > 0) return {action, version} as const;
  if (action !== 'save' && action !== 'publish') throw new MaterialError(400, '保存内容を確認してください。');
  const title = validText(body.title, '題名', materialTitleLimit);
  const description = validText(body.description, '説明', materialDescriptionLimit);
  const category = materialCategories.find(candidate => candidate === body.category);
  const kind = materialKinds.find(candidate => candidate === body.kind);
  if (!category || !kind) throw new MaterialError(400, '分類と種類を選んでください。');
  return {action, version, title, description, category, kind} as const;
}

async function readExact(handle: FileHandle, length: number, position: number): Promise<Buffer | null> {
  const buf = Buffer.allocUnsafe(length);
  let read = 0;
  while (read < length) {
    const res = await handle.read(buf, read, length - read, position + read);
    if (res.bytesRead === 0) return null;
    read += res.bytesRead;
  }
  return buf;
}

const MAX_MP4_BOXES = 512;
const UPLOAD_CHUNK_TIMEOUT_MS = 30_000;

async function readExactInto(handle: FileHandle, buf: Buffer, length: number, position: number): Promise<boolean> {
  let read = 0;
  while (read < length) {
    const res = await handle.read(buf, read, length - read, position + read);
    if (res.bytesRead === 0) return false;
    read += res.bytesRead;
  }
  return true;
}

async function validMp4File(handle: FileHandle, fileSize: number): Promise<boolean> {
  if (fileSize < 24) return false;
  const headerBuf = Buffer.allocUnsafe(16);
  if (!await readExactInto(handle, headerBuf, 8, 0)) return false;
  if (headerBuf.toString('latin1', 4, 8) !== 'ftyp') return false;
  let metadata = false, media = false;
  let boxes = 0;
  for (let offset = 0; offset <= fileSize - 8;) {
    if (++boxes > MAX_MP4_BOXES) return false;
    if (!await readExactInto(handle, headerBuf, 8, offset)) return false;
    let size = headerBuf.readUInt32BE(0);
    let header = 8;
    if (size === 1) {
      if (offset > fileSize - 16) return false;
      if (!await readExactInto(handle, headerBuf, 8, offset + 8)) return false;
      const extendedSize = headerBuf.readBigUInt64BE(0);
      if (extendedSize > BigInt(fileSize - offset)) return false;
      size = Number(extendedSize);
      header = 16;
    } else if (size === 0) size = fileSize - offset;
    if (size < header || offset + size > fileSize) return false;
    const type = headerBuf.toString('latin1', 4, 8);
    if (type === 'moov') metadata = size > header;
    if (type === 'mdat') media = size > header;
    offset += size;
    if (offset === fileSize) return metadata && media;
  }
  return false;
}

async function validPdfFile(handle: FileHandle, fileSize: number): Promise<boolean> {
  if (fileSize < 12) return false;
  const head = await readExact(handle, 8, 0);
  if (!head || !/^%PDF-\d\.\d/.test(head.toString('latin1'))) return false;
  const tailLen = Math.min(1024, fileSize);
  const tail = await readExact(handle, tailLen, fileSize - tailLen);
  return Boolean(tail && /%%EOF\s*$/.test(tail.toString('latin1')));
}

export type StagedMaterialFile = {
  filePath: string;
  size: number;
  cleanup: () => Promise<void>;
};

export async function readMaterialFile(request: Request, kind: MaterialKind): Promise<StagedMaterialFile> {
  const file = materialFiles[kind];
  const limit = file.mib * 1024 ** 2;
  const mime = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (mime !== file.mime && mime !== 'application/octet-stream') {
    throw new MaterialError(415, `${file.extension.toUpperCase()}ファイルを選んでください。`);
  }
  const sizeError = () => new MaterialError(413, `${file.mib}MiB 以下のファイルを選んでください。`);
  if (Number(request.headers.get('content-length')) > limit) throw sizeError();
  const reader = request.body?.getReader();
  if (!reader) throw new MaterialError(400, 'ファイルを選んでください。');
  const filePath = join(tmpdir(), `melife-material-${randomUUID()}`);
  const cleanup = () => unlink(filePath).catch(() => {});
  let handle: FileHandle | null = null;
  let length = 0;
  try {
    handle = await open(filePath, 'wx+', 0o600);
    while (true) {
      let chunkTimer: ReturnType<typeof setTimeout> | undefined;
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) => {
            chunkTimer = setTimeout(() => {
              void reader.cancel().catch(() => {});
              reject(new MaterialError(408, 'ファイルの送信が時間内に完了しませんでした。もう一度お試しください。'));
            }, UPLOAD_CHUNK_TIMEOUT_MS);
          }),
        ]);
      } finally {
        if (chunkTimer) clearTimeout(chunkTimer);
      }
      const {done, value} = result;
      if (done) break;
      length += value.length;
      if (length > limit) {
        void reader.cancel().catch(() => {});
        throw sizeError();
      }
      await handle.write(value);
    }
    const valid = kind === 'VIDEO'
      ? await validMp4File(handle, length)
      : await validPdfFile(handle, length);
    if (!valid) throw new MaterialError(415, `ファイルの内容を確認できません。再生できる ${file.extension.toUpperCase()} を選んでください。`);
    await handle.close();
    handle = null;
    return {filePath, size: length, cleanup};
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    await cleanup();
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function getMaterialRange(value: string | null, size: number) {
  if (!value) return null;
  const trimmed = value.trim();
  // RFC 9110 §14.2: ignore multi-range headers (e.g. PDFium viewer) and serve full 200 instead of 416.
  if (trimmed.includes(',')) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(trimmed);
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  const start = first ?? Math.max(0, size - (last ?? 0));
  const end = first !== null && last !== null ? Math.min(last, size - 1) : size - 1;
  return start <= end ? {start, end} : false;
}
