import type { NaviModelProvider } from './types';

export type NaviModelConfig = {provider?: NaviModelProvider; apiKey: string; backupApiKey?: string; model: string};

export function readNaviModelConfig(mode: 'account' | 'demo', env: Record<string, string | undefined> = process.env): NaviModelConfig {
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const backupKey = env.GEMINI_API_KEY_BACKUP?.trim() ?? '';
  const apiKey = geminiKey || backupKey;
  if (mode === 'demo' ? Boolean(apiKey) : env.AI_NAVI_PROVIDER === 'gemini') {
    return {
      provider: 'gemini',
      apiKey,
      ...(backupKey && backupKey !== apiKey ? {backupApiKey: backupKey} : {}),
      model: env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    };
  }
  return {provider: 'openai', apiKey: env.OPENAI_API_KEY?.trim() ?? '', model: env.OPENAI_MODEL?.trim() ?? ''};
}
