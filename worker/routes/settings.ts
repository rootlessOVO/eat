import { Hono } from 'hono';
import { z } from 'zod';
import type { AiRelaySettings } from '../../shared/types';
import { callChatCompletion } from '../ai/openaiClient';
import { safeJsonParse } from '../db/mappers';
import {
  getEnvAiDefaults,
  maskApiKey,
  type HonoAppEnv,
  type WorkerBindings,
} from '../env';

export const AI_SETTINGS_KEY = 'ai_relay_settings';

interface StoredAiSettings {
  baseUrl?: string;
  apiKey?: string;
  defaultModel?: string;
  visionModel?: string;
  modelPresets?: string[];
}

export interface EffectiveAiRuntimeConfig {
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  visionModel: string;
  modelPresets: string[];
  source: 'db' | 'env';
}

const urlSchema = z
  .string()
  .trim()
  .min(1, '中转站地址不能为空')
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: '中转站地址必须以 http:// 或 https:// 开头' }
  );

const updateAiSettingsSchema = z.object({
  baseUrl: urlSchema.optional(),
  apiKey: z.string().trim().max(500).optional(),
  clearApiKey: z.boolean().optional(),
  defaultModel: z.string().trim().min(1, '默认模型名称不能为空').max(120).optional(),
  visionModel: z.string().trim().min(1, '视觉模型名称不能为空').max(120).optional(),
  modelPresets: z.array(z.string().trim().min(1).max(120)).min(1).max(30).optional(),
});

const testAiSettingsSchema = z.object({
  baseUrl: urlSchema.optional(),
  apiKey: z.string().trim().max(500).optional(),
  model: z.string().trim().min(1).max(120).optional(),
});

async function loadStoredAiSettings(db: D1Database): Promise<StoredAiSettings | null> {
  const row = await db
    .prepare(`SELECT value_json FROM app_settings WHERE key = ?`)
    .bind(AI_SETTINGS_KEY)
    .first<{ value_json: string }>();

  if (!row) return null;
  const parsed = safeJsonParse<StoredAiSettings | null>(row.value_json, null);
  return parsed && typeof parsed === 'object' ? parsed : null;
}

export async function getEffectiveAiRuntimeConfig(
  db: D1Database,
  env: WorkerBindings
): Promise<EffectiveAiRuntimeConfig> {
  const envDefaults = getEnvAiDefaults(env);
  const stored = await loadStoredAiSettings(db);

  if (!stored) {
    return {
      ...envDefaults,
      source: 'env',
    };
  }

  const baseUrl = (stored.baseUrl?.trim() || envDefaults.baseUrl).replace(/\/+$/, '');
  const apiKey =
    stored.apiKey && stored.apiKey.trim().length > 0
      ? stored.apiKey.trim()
      : envDefaults.apiKey;
  const defaultModel = stored.defaultModel?.trim() || envDefaults.defaultModel;
  const visionModel = stored.visionModel?.trim() || envDefaults.visionModel;
  const modelPresets =
    Array.isArray(stored.modelPresets) && stored.modelPresets.length > 0
      ? Array.from(
          new Set(
            stored.modelPresets
              .map((m) => String(m).trim())
              .filter((m) => m.length > 0)
          )
        )
      : envDefaults.modelPresets;

  return {
    baseUrl,
    apiKey,
    defaultModel,
    visionModel,
    modelPresets,
    source: 'db',
  };
}

export async function getMaskedAiSettings(
  db: D1Database,
  env: WorkerBindings
): Promise<AiRelaySettings> {
  const effective = await getEffectiveAiRuntimeConfig(db, env);
  return {
    baseUrl: effective.baseUrl,
    hasApiKey: effective.apiKey.length > 0,
    maskedApiKey: maskApiKey(effective.apiKey),
    defaultModel: effective.defaultModel,
    visionModel: effective.visionModel,
    modelPresets: effective.modelPresets,
    source: effective.source,
  };
}

export function createSettingsRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/ai', async (c) => {
    const settings = await getMaskedAiSettings(c.env.DB, c.env);
    return c.json(settings);
  });

  router.put('/ai', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = updateAiSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const input = parsed.data;
    const existing = (await loadStoredAiSettings(c.env.DB)) ?? {};
    const envDefaults = getEnvAiDefaults(c.env);

    let nextApiKey = existing.apiKey ?? '';
    if (input.clearApiKey) {
      nextApiKey = '';
    } else if (input.apiKey !== undefined && input.apiKey.trim().length > 0) {
      nextApiKey = input.apiKey.trim();
    }

    const nextStored: StoredAiSettings = {
      baseUrl: (input.baseUrl ?? existing.baseUrl ?? envDefaults.baseUrl).replace(/\/+$/, ''),
      apiKey: nextApiKey,
      defaultModel: input.defaultModel ?? existing.defaultModel ?? envDefaults.defaultModel,
      visionModel: input.visionModel ?? existing.visionModel ?? envDefaults.visionModel,
      modelPresets:
        input.modelPresets !== undefined
          ? Array.from(new Set(input.modelPresets))
          : existing.modelPresets ?? envDefaults.modelPresets,
    };

    const now = new Date().toISOString();
    await c.env.DB.prepare(
      `INSERT INTO app_settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`
    )
      .bind(AI_SETTINGS_KEY, JSON.stringify(nextStored), now)
      .run();

    const masked = await getMaskedAiSettings(c.env.DB, c.env);
    return c.json(masked);
  });

  router.post('/ai/test', async (c) => {
    let raw: unknown = {};
    try {
      const text = await c.req.text();
      if (text.trim()) {
        raw = JSON.parse(text);
      }
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = testAiSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const effective = await getEffectiveAiRuntimeConfig(c.env.DB, c.env);
    const baseUrl = (parsed.data.baseUrl || effective.baseUrl).replace(/\/+$/, '');
    const apiKey =
      parsed.data.apiKey && parsed.data.apiKey.trim().length > 0
        ? parsed.data.apiKey.trim()
        : effective.apiKey;
    const model = parsed.data.model || effective.defaultModel;

    if (!apiKey) {
      return c.json(
        {
          ok: false,
          model,
          latencyMs: 0,
          message: '尚未配置 API Key，请先填写中转站 API Key 或配置环境变量 AI_API_KEY。',
        },
        400
      );
    }

    const startedAt = Date.now();
    try {
      const result = await callChatCompletion(
        {
          baseUrl,
          apiKey,
          model,
          timeoutMs: 15_000,
        },
        {
          messages: [{ role: 'user', content: '回复 OK' }],
          max_tokens: 1,
          temperature: 0,
        }
      );

      const latencyMs = Date.now() - startedAt;
      return c.json({
        ok: true,
        model: result.model || model,
        latencyMs,
        message: `连接成功（${latencyMs}ms）`,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      return c.json({
        ok: false,
        model,
        latencyMs,
        message: err instanceof Error ? err.message : '连接测试失败，请检查中转站配置',
      });
    }
  });

  return router;
}
