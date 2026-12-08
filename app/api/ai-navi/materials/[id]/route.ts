import {authJson} from '../../../../../server/auth/http';
import {getCurrentAccountIdentity} from '../../../../../server/auth/server';
import {getDatabase} from '../../../../../server/db/client';
import {readNaviMaterial} from '../../../../../server/ai-navi/store';

const materialId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET(_request: Request, {params}: {params: Promise<{id: string}>}) {
  try {
    if (!await getCurrentAccountIdentity()) return authJson({message: 'ログインしてから教材を開いてください。'}, 401);
    const {id} = await params;
    const material = materialId.test(id) ? await readNaviMaterial(getDatabase(), id) : null;
    if (!material) return authJson({message: 'この教材は現在公開されていません。'}, 404);
    return authJson(material);
  } catch {
    return authJson({message: '教材を読み込めませんでした。'}, 503);
  }
}
