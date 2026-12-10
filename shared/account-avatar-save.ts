import {validAppearance, type AvatarAppearance} from './demo-profile';

export type AccountAvatar = {
  ownerId: string;
  appearance: AvatarAppearance | null;
  version: number;
};

export function avatarSaveInput(value: unknown): {appearance: AvatarAppearance; version: number} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('外見の設定を確認してください。');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => key !== 'appearance' && key !== 'version')) throw new Error('外見の設定を確認してください。');
  if (!validAppearance(input.appearance) || !Number.isSafeInteger(input.version)
      || (input.version as number) < 0 || (input.version as number) >= 2_147_483_647) {
    throw new Error('外見の設定を確認してください。');
  }
  const appearance = input.appearance;
  if (appearance.version !== 3) {
    return {appearance: {version: appearance.version, baseVariant: appearance.baseVariant, parts: appearance.parts, colors: appearance.colors, ...(appearance.version === 2 ? {costume: appearance.costume} : {})}, version: input.version as number};
  }
  return {appearance, version: input.version as number};
}

export class AvatarSaveError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
  }
}

export async function saveAvatar(ownerId: string, appearance: AvatarAppearance, version: number): Promise<AccountAvatar> {
  let response: Response;
  try {
    response = await fetch('/api/account/avatar', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-Profile-Owner': ownerId},
      body: JSON.stringify({appearance, version}),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new AvatarSaveError('保存結果を確認できませんでした。編集内容は残っています。通信状態を確認して、もう一度お試しください。');
  }
  let data: Record<string, unknown> = {};
  try {
    const parsed = await response.json();
    if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
  } catch {
    if (response.ok) throw new AvatarSaveError('保存結果を確認できませんでした。マイページで確認してください。');
  }
  if (!response.ok) throw new AvatarSaveError(typeof data.message === 'string' && data.message ? data.message : '保存できませんでした。もう一度お試しください。', response.status);
  if (data.ownerId !== ownerId || !validAppearance(data.appearance) || !Number.isSafeInteger(data.version)) {
    throw new AvatarSaveError('保存結果を確認できませんでした。マイページで確認してください。');
  }
  const saved: AccountAvatar = {ownerId: data.ownerId, appearance: data.appearance, version: data.version as number};
  try {
    const channel = new BroadcastChannel('melife-avatar');
    channel.postMessage({ownerId, version: saved.version});
    channel.close();
  } catch { /* The world also refreshes its session on focus and periodically. */ }
  return saved;
}
