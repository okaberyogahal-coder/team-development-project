import type { NaviModelProvider } from './types';
import { readGeminiConfig } from '../ai/gemini';

export type NaviModelConfig = {provider?: NaviModelProvider; apiKey: string; backupApiKey?: string; model: string};

export function readNaviModelConfig(mode: 'account' | 'demo', env: Record<string, string | undefined> = process.env): NaviModelConfig {
  const gemini = readGeminiConfig(env);
  if (mode === 'demo' ? Boolean(gemini.apiKey) : env.AI_NAVI_PROVIDER === 'gemini') {
    return {provider: 'gemini', ...gemini};
  }
  return {provider: 'openai', apiKey: env.OPENAI_API_KEY?.trim() ?? '', model: env.OPENAI_MODEL?.trim() ?? ''};
}
