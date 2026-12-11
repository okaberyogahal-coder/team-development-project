type GeminiConfig = {apiKey: string; backupApiKey?: string; model: string};
type GeminiPrompt = {instructions: string; input: string; schema: object; maxOutputTokens: number};

export function readGeminiConfig(env: Record<string, string | undefined>): GeminiConfig {
  const backupKey = env.GEMINI_API_KEY_BACKUP?.trim() ?? '';
  const apiKey = env.GEMINI_API_KEY?.trim() || backupKey;
  return {
    apiKey,
    ...(backupKey && backupKey !== apiKey ? {backupApiKey: backupKey} : {}),
    model: env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  };
}

async function shouldRetryWithBackupKey(response: Response): Promise<boolean> {
  if (response.status === 401 || response.status === 402 || response.status === 429) return true;
  if (response.status !== 400 && response.status !== 403) return false;

  let data: {error?: {details?: unknown; message?: unknown}} | null;
  try {
    data = await (typeof response.clone === 'function' ? response.clone() : response).json();
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
  const {details, message} = data?.error ?? {};
  return (Array.isArray(details) && details.some(detail =>
    detail?.['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo' &&
    typeof detail.reason === 'string' &&
    (detail.reason.startsWith('API_KEY_') || detail.reason === 'BILLING_DISABLED'),
  )) || (typeof message === 'string' &&
    /^(?:API key not valid\.|API key expired\.|Your API key was reported as leaked\.)/i.test(message));
}

export async function requestGemini(
  config: GeminiConfig, prompt: GeminiPrompt, signal: AbortSignal, fetcher: typeof fetch,
): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
  const body = JSON.stringify({
    systemInstruction: {parts: [{text: prompt.instructions}]},
    contents: [{role: 'user', parts: [{text: prompt.input}]}],
    generationConfig: {responseMimeType: 'application/json', responseJsonSchema: prompt.schema, maxOutputTokens: prompt.maxOutputTokens},
  });
  const request = (apiKey: string) => fetcher(url, {
    method: 'POST', signal, body,
    headers: {'x-goog-api-key': apiKey, 'Content-Type': 'application/json'},
  });
  const response = await request(config.apiKey);
  const backup = config.backupApiKey;
  if (!backup || backup === config.apiKey || !(await shouldRetryWithBackupKey(response))) return response;
  if (!response.bodyUsed) await response.body?.cancel().catch(() => {});
  signal.throwIfAborted();
  return request(backup);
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
