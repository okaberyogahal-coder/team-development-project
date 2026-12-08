import { allowAuthAttempt, authJson, checkOrigin } from '../../../../../server/auth/http';
import { readAccountIdentity } from '../../../../../server/auth/session';
import { getDatabase } from '../../../../../server/db/client';
import { readInstructorJSON } from '../../../../../server/ai-instructor/http';
import { generateTutorReply } from '../../../../../server/ai-instructor/model';
import { gradePilotQuestion, readPilotModelConfig, readPublishedPilot, savePilotProgress } from '../../../../../server/ai-instructor/pilot';
import { getMaterialInstructorStore } from '../../../../../server/ai-instructor/pilot-store';
import { InstructorError } from '../../../../../server/ai-instructor/store';
import { exactKeys, LocalHttpError } from '../../../../../server/local-demo/http';
import { materialIdPattern } from '../../../../../shared/materials';

export const runtime = 'nodejs';

const store = getMaterialInstructorStore();
const failures: Record<string, [number, string]> = {
  UNSELECTED: [401, 'ログインして学習を続けてください。'],
  FORBIDDEN: [403, 'この場所からは操作できません。'],
  NOT_FOUND: [404, 'この教材のAI講師は利用できません。'],
  EXPIRED: [410, '会話が期限切れになりました。もう一度質問してください。'],
  STALE: [409, '学習内容が更新されました。画面を更新してください。'],
  INVALID: [400, '入力内容を確認してください。'],
  TOO_LARGE: [413, '入力内容が長すぎます。'],
  BUSY: [429, '前の質問を処理しています。'],
  LIMIT: [429, 'このログインでの質問上限に達しました。'],
  RATE_LIMIT: [429, '少し時間をおいて質問してください。'],
  UPSTREAM_LIMIT: [429, '接続先のAIの利用枠に達しました。利用枠が回復してからお試しください。'],
  CAPACITY: [429, '現在は質問が混み合っています。少し時間をおいてお試しください。'],
  UNCONFIGURED: [503, 'AI講師への接続を準備しています。教材と確認問題は利用できます。'],
  UPSTREAM: [502, 'AIに接続できませんでした。もう一度質問してください。'],
  TIMEOUT: [504, 'AIの回答が時間内に届きませんでした。'],
  REFUSED: [502, '今回はAIの回答を取得できませんでした。'],
  INVALID_OUTPUT: [502, '教材の根拠を含む回答として確認できませんでした。'],
  STORE_FAILED: [503, '学習データを処理できませんでした。もう一度お試しください。'],
};

function failure(code: string, status?: number) {
  const [defaultStatus, message] = failures[code] ?? failures.STORE_FAILED;
  return authJson({error: {code, message}}, status ?? defaultStatus);
}

export async function POST(request: Request, {params}: {params: Promise<{id: string}>}) {
  if (!checkOrigin(request)) return failure('FORBIDDEN');
  const {id} = await params;
  if (!materialIdPattern.test(id)) return failure('NOT_FOUND');
  try {
    const session = await readAccountIdentity(request.headers, getDatabase);
    if (!session) return failure('UNSELECTED');
    const db = getDatabase();
    const body = await readInstructorJSON(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return failure('INVALID');
    const form = body as Record<string, unknown>;
    const lesson = await readPublishedPilot(db, id.toLowerCase());
    if (!lesson) return failure('NOT_FOUND');
    if (form.version !== lesson.version) return failure('STALE');
    const section = lesson.sections.find(item => item.id === form.sectionId);
    if (!section) return failure('INVALID');

    if (form.action === 'section' && exactKeys(form, ['action', 'version', 'sectionId'])) {
      await savePilotProgress(db, session.userId, lesson, section.id);
      return authJson({saved: true});
    }
    if (form.action === 'answer' && exactKeys(form, ['action', 'version', 'sectionId', 'questionId', 'choice'])) {
      if (typeof form.questionId !== 'string' || typeof form.choice !== 'number') return failure('INVALID');
      let grade;
      try { grade = gradePilotQuestion(form.questionId, form.choice); }
      catch { return failure('INVALID'); }
      if (grade.sectionId !== section.id) return failure('INVALID');
      const result = await savePilotProgress(db, session.userId, lesson, section.id, {
        questionId: form.questionId, choice: form.choice,
      });
      return authJson({result});
    }

    if (form.action !== 'question' ||
        !exactKeys(form, ['action', 'version', 'sectionId', 'conversationId', 'sequence', 'consent', 'mode', 'question']) ||
        (form.conversationId !== null && (typeof form.conversationId !== 'string' || !materialIdPattern.test(form.conversationId))) ||
        !Number.isSafeInteger(form.sequence) || Number(form.sequence) < 0 ||
        !['question', 'simple', 'example'].some(mode => mode === form.mode) ||
        typeof form.question !== 'string' || [...form.question].length > 1000 ||
        (form.mode === 'question' && !form.question.trim())) return failure('INVALID');

    const config = readPilotModelConfig();
    if (!config.apiKey || !config.model) return failure('UNCONFIGURED');
    if (form.consent !== config.provider) return failure('STALE');
    const question = form.mode === 'simple' ? `「${section.title}」をやさしく説明してください。`
      : form.mode === 'example' ? `「${section.title}」の身近な具体例を教えてください。`
        : `「${section.title}」について：${form.question.trim()}`;
    const now = Date.now();
    const sequence = Number(form.sequence);
    const ownerKey = session.userId;
    if (form.conversationId === null) {
      if (sequence !== 0) return failure('STALE');
    } else {
      const existing = store.get(ownerKey, form.conversationId, now);
      if (existing.materialId !== lesson.id || existing.materialVersion !== lesson.version || existing.sequence !== sequence) {
        return failure('STALE');
      }
    }
    if (!await allowAuthAttempt(db, 'material-tutor-question', session.userId, 3)) return failure('RATE_LIMIT');
    const [before, beforeLesson] = await Promise.all([
      readAccountIdentity(request.headers, getDatabase),
      readPublishedPilot(db, lesson.id),
    ]);
    if (before?.sessionId !== session.sessionId || before.userId !== session.userId) return failure('UNSELECTED');
    if (beforeLesson?.version !== lesson.version) return failure('STALE');

    const conversation = form.conversationId
      ? store.get(ownerKey, form.conversationId, Date.now())
      : store.start(ownerKey, lesson, Date.now());
    if (conversation.materialId !== lesson.id || conversation.materialVersion !== lesson.version) return failure('STALE');
    const lease = store.beginQuestion(ownerKey, conversation.conversationId, sequence, Date.now());
    try {
      const reply = await generateTutorReply({lesson: lease.lesson, messages: lease.messages, question}, config);
      const [current, reloaded] = await Promise.all([
        readAccountIdentity(request.headers, getDatabase),
        readPublishedPilot(db, lesson.id),
      ]);
      if (current?.sessionId !== session.sessionId || current.userId !== session.userId) {
        store.clearConversations(ownerKey);
        return failure('UNSELECTED');
      }
      if (reloaded?.version !== lesson.version) return failure('STALE');
      return authJson({conversation: store.finishQuestion(lease, question, reply, Date.now())});
    } finally {
      store.cancelQuestion(lease);
    }
  } catch (error) {
    if (error instanceof LocalHttpError) return failure(error.code, error.status);
    if (error instanceof InstructorError) return failure(error.code);
    return failure('STORE_FAILED');
  }
}
