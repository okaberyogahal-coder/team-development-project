import { createHash } from 'node:crypto';

export type GeminiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
type GeminiConfig = {apiKey: string; backupApiKey?: string; model: string; thinkingLevel?: GeminiThinkingLevel};
type GeminiPrompt = {instructions: string; input: string; schema: object; maxOutputTokens: number};
type GeminiRequestOptions = {cooldowns?: Map<string, number>; now?: () => number};

const validThinkingLevels = new Set<GeminiThinkingLevel>(['minimal', 'low', 'medium', 'high']);
const defaultKeyCooldowns = new Map<string, number>();
const persistentKeyCooldownMs = 5 * 60 * 1000;
const rateLimitKeyCooldownMs = 30 * 1000;

function keyHash(apiKey: string): string {
  return createHash('sha256').update(apiKey).digest('hex');
}

function readThinkingLevel(raw: string | undefined): GeminiThinkingLevel | undefined {
  const value = raw?.trim().toLowerCase();
  return value && validThinkingLevels.has(value as GeminiThinkingLevel)
    ? (value as GeminiThinkingLevel)
    : undefined;
}

export function readGeminiConfig(env: Record<string, string | undefined>): GeminiConfig {
  const backupKey = env.GEMINI_API_KEY_BACKUP?.trim() ?? '';
  const apiKey = env.GEMINI_API_KEY?.trim() || backupKey;
  const thinkingLevel = readThinkingLevel(env.GEMINI_THINKING_LEVEL);
  return {
    apiKey,
    ...(backupKey && backupKey !== apiKey ? {backupApiKey: backupKey} : {}),
    model: env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    ...(thinkingLevel ? {thinkingLevel} : {}),
  };
}

async function fallbackCooldownMs(response: Response): Promise<number> {
  if (response.status === 429) return rateLimitKeyCooldownMs;
  if (response.status === 401 || response.status === 402) return persistentKeyCooldownMs;
  if (response.status !== 400 && response.status !== 403) return 0;

  let data: {error?: {details?: unknown; message?: unknown}} | null;
  try {
    data = await (typeof response.clone === 'function' ? response.clone() : response).json();
  } catch (error) {
    if (error instanceof SyntaxError) return 0;
    throw error;
  }
  const {details, message} = data?.error ?? {};
  const isKeyOrBillingError = (Array.isArray(details) && details.some(detail =>
    detail?.['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo' &&
    typeof detail.reason === 'string' &&
    (detail.reason.startsWith('API_KEY_') || detail.reason === 'BILLING_DISABLED'),
  )) || (typeof message === 'string' &&
    /^(?:API key not valid\.|API key expired\.|Your API key was reported as leaked\.)/i.test(message));
  return isKeyOrBillingError ? persistentKeyCooldownMs : 0;
}

export async function requestGemini(
  config: GeminiConfig,
  prompt: GeminiPrompt,
  signal: AbortSignal,
  fetcher: typeof fetch,
  options?: GeminiRequestOptions,
): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
  const thinkingLevel = config.thinkingLevel ?? (/^gemini-3/i.test(config.model) ? 'low' : undefined);
  const body = JSON.stringify({
    systemInstruction: {parts: [{text: prompt.instructions}]},
    contents: [{role: 'user', parts: [{text: prompt.input}]}],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: prompt.schema,
      maxOutputTokens: prompt.maxOutputTokens,
      ...(thinkingLevel ? {thinkingConfig: {thinkingLevel}} : {}),
    },
  });
  const request = (apiKey: string) => fetcher(url, {
    method: 'POST', signal, body,
    headers: {'x-goog-api-key': apiKey, 'Content-Type': 'application/json'},
  });

  const backup = config.backupApiKey;
  if (!backup || backup === config.apiKey) return request(config.apiKey);

  const cooldowns = options?.cooldowns ?? (fetcher === fetch ? defaultKeyCooldowns : null);
  const now = (options?.now ?? Date.now)();
  const primaryId = keyHash(config.apiKey);
  const primaryCoolingDown = Boolean(cooldowns && (cooldowns.get(primaryId) ?? 0) > now);
  const firstKey = primaryCoolingDown ? backup : config.apiKey;
  const secondKey = primaryCoolingDown ? config.apiKey : backup;

  const response = await request(firstKey);
  const cooldownMs = await fallbackCooldownMs(response);
  if (cooldownMs <= 0) return response;

  if (cooldowns) {
    if (!primaryCoolingDown) cooldowns.set(primaryId, now + cooldownMs);
    else cooldowns.delete(primaryId);
  }
  if (!response.bodyUsed) await response.body?.cancel().catch(() => {});
  signal.throwIfAborted();
  return request(secondKey);
}

export class GeminiOutputError extends Error {
  constructor(public readonly code: 'INVALID_OUTPUT' | 'REFUSED') { super(code); }
}

export function readGeminiText(data: unknown): string {
  if (!data || typeof data !== 'object') throw new GeminiOutputError('INVALID_OUTPUT');
  const result = data as {
    promptFeedback?: {blockReason?: string};
    candidates?: {finishReason?: string; content?: {parts?: {text?: string; thought?: boolean}[]}}[];
  };
  const block = result.promptFeedback?.blockReason;
  if (block && block !== 'BLOCK_REASON_UNSPECIFIED') throw new GeminiOutputError('REFUSED');
  const candidate = Array.isArray(result.candidates) ? result.candidates[0] : undefined;
  const finish = candidate?.finishReason;
  if (finish && ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'MODEL_ARMOR'].includes(finish)) {
    throw new GeminiOutputError('REFUSED');
  }
  const parts = candidate?.content?.parts;
  if (finish !== 'STOP' || !Array.isArray(parts)) throw new GeminiOutputError('INVALID_OUTPUT');
  return parts.map(part => !part?.thought && typeof part?.text === 'string' ? part.text : '').join('');
}
