import {materialIdPattern} from '../../../../shared/materials';
import {allowAuthAttempt, authJson, checkOrigin, readAuthJson} from '../../../../server/auth/http';
import {getCurrentAccountIdentity} from '../../../../server/auth/server';
import {getDatabase} from '../../../../server/db/client';
import {saveMaterial} from '../../../../server/materials/store';
import {MaterialError, parseMaterialChange} from '../../../../server/materials/validation';

export async function POST(request: Request, {params}: {params: Promise<{id: string}>}) {
  if (!checkOrigin(request)) return authJson({message: 'この操作を受け付けられません。'}, 403);
  try {
    const identity = await getCurrentAccountIdentity();
    if (!identity) return authJson({message: 'ログインしてから教材を管理してください。'}, 401);
    const {id} = await params;
    if (!materialIdPattern.test(id)) return authJson({message: '教材が見つかりません。'}, 404);
    const database = getDatabase();
    if (!await allowAuthAttempt(database, 'material-save', identity.userId, 30)) {
      return authJson({message: '操作回数が多いため、1分ほど待ってください。'}, 429, {'Retry-After': '60'});
    }
    const body = await readAuthJson(request).catch(() => { throw new MaterialError(400, '保存内容を確認してください。'); });
    return authJson(await saveMaterial(database, identity.userId, id, parseMaterialChange(body)));
  } catch (error) {
    if (error instanceof MaterialError) return authJson({message: error.message}, error.status);
    return authJson({message: '教材を保存できませんでした。もう一度お試しください。'}, 503);
  }
}
