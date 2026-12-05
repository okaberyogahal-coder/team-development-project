import { createHash } from 'node:crypto';
import { hasNaviEvidence, isNaviQuestion, naviQuestionIds, type NaviQuestion } from '../../shared/ai-navi-questions';
import { authJson, checkOrigin, readAuthJson } from '../auth/http';
import { AiNaviError, generateSuggestions } from './openai';
import { buildNaviContext } from './store';
import type { DiscoveryContext, NaviData, Suggestion } from './types';

type Session = {userId: string; sessionId: string};
type Dependencies = {
  session: (headers: Headers) => Promise<Session | null>;
  read: (userId: string) => Promise<NaviData>;
  allow: (userId: string) => Promise<boolean>;
  config: {apiKey: string; model: string};
  generate?: typeof generateSuggestions;
};

const headers = {Vary: 'Cookie', 'Cross-Origin-Resource-Policy': 'same-origin'};
const messages = {
  UNAUTHENTICATED: 'ログインしてからお使いください。',
  INVALID: '質問の選択とデータ利用への同意を確認してください。',
  NO_EVIDENCE: 'この質問に答えるためのデータがありません。',
  UNCONFIGURED: 'AI未来ナビは現在準備中です。教材と履歴は確認できます。',
  STORE_FAILED: '学習データを読み込めませんでした。もう一度お試しください。',
  RATE_LIMIT: '実行回数の上限に達しました。1分ほど待ってからお試しください。',
  BUSY: '前の提案を作成しています。少し待ってからお試しください。',
  STALE: '学習データが更新されました。内容を確認してから再度お試しください。',
  TIMEOUT: '提案に時間がかかっています。もう一度お試しください。',
  UPSTREAM: 'AIに接続できませんでした。時間をおいてお試しください。',
  INVALID_OUTPUT: '提案の内容を確認できませんでした。もう一度お試しください。',
  REFUSED: '今回は提案を取得できませんでした。',
};

function failure(code: keyof typeof messages, status: number) {
  return authJson({error: {code, message: messages[code]}}, status,
    code === 'RATE_LIMIT' ? {...headers, 'Retry-After': '60'} : headers);
}

function fingerprint(session: Session, data: unknown) {
  return createHash('sha256').update(JSON.stringify([
    session.userId, session.sessionId, data,
  ])).digest('hex');
}

function revision(session: Session, {popularity, ...data}: NaviData) {
  // Exclude the moving window timestamps. A change in the aggregate results still invalidates the revision.
  return fingerprint(session, [data, popularity.activeUsers, popularity.items]);
}

function questionRevision(session: Session, data: NaviData, context: DiscoveryContext) {
  const evidence = new Set(context.history.map(item => item.id));
  const candidates = new Set(context.candidates.map(item => item.id));
  return fingerprint(session, [
    context.question, data.history.filter(item => evidence.has(item.id)), context.interests,
    context.candidates.map(item => [item.id, item.sources]),
    data.materials.filter(item => candidates.has(item.id)),
    context.popularity.activeUsers, context.popularity.items,
  ]);
}

function addEvidenceReasons(suggestions: Suggestion[], data: NaviData): Suggestion[] {
  const titles = new Map(data.materials.map(item => [item.id, item.title]));
  const facts = {
    history: new Map(data.history.map(item => [
      item.id, `「${item.title}」を${item.kind === 'complete' ? '受講完了' : '閲覧'}した記録があります。`,
    ])),
    interest: new Map(data.interests.map(item => [item.id, `「${item.label}」が関心として登録されています。`])),
    popularity: new Map(data.popularity.items.map(item => [
      item.materialId, `「${titles.get(item.materialId)}」は直近30日で${data.popularity.activeUsers}人中${item.users}人が利用しました。`,
    ])),
  };
  return suggestions.map(item => ({
    ...item,
    reason: item.evidenceIds.map(id => facts[item.basis].get(id)).filter(Boolean).join(''),
  }));
}

export function createNaviHandlers(deps: Dependencies) {
  const configured = Boolean(deps.config.apiKey.trim() && deps.config.model.trim());
  const generate = deps.generate ?? generateSuggestions;
  const inFlight = new Set<string>();

  async function GET(request: Request) {
    try {
      const session = await deps.session(request.headers);
      if (!session) return failure('UNAUTHENTICATED', 401);
      const data = await deps.read(session.userId);
      const latestSession = await deps.session(request.headers);
      if (latestSession?.sessionId !== session.sessionId) return failure('UNAUTHENTICATED', 401);
      const questionRevisions = Object.fromEntries(naviQuestionIds.map(question => [
        question, questionRevision(session, data, buildNaviContext(data, question)),
      ])) as Record<NaviQuestion, string>;
      const {history, interests, materials, popularity} = data;
      return authJson({history, interests, materials, popularity, revision: revision(session, data), questionRevisions, configured}, 200, headers);
    } catch {
      return failure('STORE_FAILED', 503);
    }
  }

  async function POST(request: Request) {
    try {
      if (!checkOrigin(request)) return failure('INVALID', 403);
      const session = await deps.session(request.headers);
      if (!session) return failure('UNAUTHENTICATED', 401);
      let body: unknown;
      try {
        body = await readAuthJson(request);
      } catch {
        return failure('INVALID', 400);
      }
      if (!body || typeof body !== 'object' || !('revision' in body) || !('consent' in body)
          || Object.keys(body).some(key => key !== 'revision' && key !== 'consent' && key !== 'question')
          || body.consent !== true
          || typeof body.revision !== 'string' || !/^[a-f0-9]{64}$/.test(body.revision)) {
        return failure('INVALID', 400);
      }
      const question = 'question' in body ? body.question : 'discover';
      if (!isNaviQuestion(question)) return failure('INVALID', 400);
      if (!configured) return failure('UNCONFIGURED', 503);
      if (inFlight.has(session.userId)) return failure('BUSY', 429);
      inFlight.add(session.userId);
      try {
        const data = await deps.read(session.userId);
        const context = buildNaviContext(data, question);
        const inputRevision = questionRevision(session, data, context);
        if (body.revision !== inputRevision && body.revision !== revision(session, data)) return failure('STALE', 409);
        if (!hasNaviEvidence(question, data)) {
          return question === 'discover' ? authJson({suggestions: []}, 200, headers) : failure('NO_EVIDENCE', 422);
        }
        if (!await deps.allow(session.userId)) return failure('RATE_LIMIT', 429);
        const current = await deps.session(request.headers);
        if (current?.sessionId !== session.sessionId) return failure('UNAUTHENTICATED', 401);
        let suggestions;
        try {
          suggestions = await generate(context, deps.config);
        } catch (error) {
          const code = error instanceof AiNaviError ? error.code : 'UPSTREAM';
          return failure(code, code === 'TIMEOUT' ? 504 : code === 'UNCONFIGURED' ? 503 : 502);
        }
        const latest = await deps.read(session.userId);
        const latestSession = await deps.session(request.headers);
        if (latestSession?.sessionId !== session.sessionId) return failure('UNAUTHENTICATED', 401);
        if (inputRevision !== questionRevision(session, latest, buildNaviContext(latest, question))) return failure('STALE', 409);
        return authJson({suggestions: addEvidenceReasons(suggestions, latest)}, 200, headers);
      } finally {
        inFlight.delete(session.userId);
      }
    } catch {
      return failure('STORE_FAILED', 503);
    }
  }

  return {GET, POST};
}
