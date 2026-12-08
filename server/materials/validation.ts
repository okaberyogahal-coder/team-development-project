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

function validMp4(bytes: Buffer) {
  if (bytes.length < 24 || bytes.toString('latin1', 4, 8) !== 'ftyp') return false;
  let metadata = false, media = false;
  for (let offset = 0; offset <= bytes.length - 8;) {
    let size = bytes.readUInt32BE(offset);
    let header = 8;
    if (size === 1) {
      if (offset > bytes.length - 16) return false;
      const extendedSize = bytes.readBigUInt64BE(offset + 8);
      if (extendedSize > BigInt(bytes.length - offset)) return false;
      size = Number(extendedSize);
      header = 16;
    } else if (size === 0) size = bytes.length - offset;
    if (size < header || offset + size > bytes.length) return false;
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    if (type === 'moov') metadata = size > header;
    if (type === 'mdat') media = size > header;
    offset += size;
    if (offset === bytes.length) return metadata && media;
  }
  return false;
}

export async function readMaterialFile(request: Request, kind: MaterialKind) {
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
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        void reader.cancel().catch(() => {});
        throw sizeError();
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = Buffer.concat(chunks, length);
  const valid = kind === 'VIDEO' ? validMp4(bytes)
    : /^%PDF-\d\.\d/.test(bytes.toString('latin1', 0, 8)) && /%%EOF\s*$/.test(bytes.subarray(-1024).toString('latin1'));
  if (!valid) throw new MaterialError(415, `ファイルの内容を確認できません。再生できる ${file.extension.toUpperCase()} を選んでください。`);
  return bytes;
}

export function getMaterialRange(value: string | null, size: number) {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  const start = first ?? Math.max(0, size - (last ?? 0));
  const end = first !== null && last !== null ? Math.min(last, size - 1) : size - 1;
  return start <= end ? {start, end} : false;
}
