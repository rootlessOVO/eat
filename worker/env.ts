export interface WorkerBindings {
  DB: D1Database;
  APP_PASSWORD?: string;
  JWT_SECRET?: string;
  AI_BASE_URL?: string;
  AI_API_KEY?: string;
  AI_MODEL?: string;
  AI_VISION_MODEL?: string;
  AI_MODEL_PRESETS?: string;
}

export interface AuthUserContext {
  role: 'owner';
  iat: number;
  exp: number;
}

export interface WorkerVariables {
  authUser?: AuthUserContext;
}

export interface HonoAppEnv {
  Bindings: WorkerBindings;
  Variables: WorkerVariables;
}

export interface EnvAiDefaults {
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  visionModel: string;
  modelPresets: string[];
}

export const DEFAULT_AI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_AI_MODEL = 'deepseek-chat';
export const DEFAULT_AI_VISION_MODEL = 'gemini-2.5-flash';
export const DEFAULT_AI_MODEL_PRESETS = [
  'deepseek-chat',
  'gemini-2.5-flash',
  'gpt-4o-mini',
];

export function getAppPassword(env: WorkerBindings): string {
  const configured = env.APP_PASSWORD?.trim();
  return configured && configured.length > 0 ? configured : 'eat123456';
}

export function getJwtSecret(env: WorkerBindings): string {
  const configured = env.JWT_SECRET?.trim();
  return configured && configured.length > 0
    ? configured
    : 'local-dev-secret-change-me';
}

export function parseModelPresets(raw?: string): string[] {
  if (!raw || !raw.trim()) {
    return [...DEFAULT_AI_MODEL_PRESETS];
  }
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return items.length > 0 ? Array.from(new Set(items)) : [...DEFAULT_AI_MODEL_PRESETS];
}

export function getEnvAiDefaults(env: WorkerBindings): EnvAiDefaults {
  const baseUrl = (env.AI_BASE_URL?.trim() || DEFAULT_AI_BASE_URL).replace(/\/+$/, '');
  const apiKey = env.AI_API_KEY?.trim() || '';
  const defaultModel = env.AI_MODEL?.trim() || DEFAULT_AI_MODEL;
  const visionModel = env.AI_VISION_MODEL?.trim() || DEFAULT_AI_VISION_MODEL;
  const modelPresets = parseModelPresets(env.AI_MODEL_PRESETS);
  return {
    baseUrl,
    apiKey,
    defaultModel,
    visionModel,
    modelPresets,
  };
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}****`;
  }
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
