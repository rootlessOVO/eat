import { Hono } from 'hono';
import { z } from 'zod';
import type { HonoAppEnv } from '../env';
import {
  addDaysToDate,
  generateId,
  getChinaDateString,
  mapMemoryRow,
  type MemoryRow,
} from '../db/mappers';

const memoryCategorySchema = z.enum([
  'preference',
  'taboo',
  'sauce_guide',
  'iron_rule',
  'cooldown',
]);

const createMemorySchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  category: memoryCategorySchema,
  title: z.string().trim().min(1, '标题不能为空').max(120),
  content: z.string().trim().min(1, '内容不能为空').max(2000),
  structuredMeta: z.record(z.unknown()).nullable().optional(),
  isActive: z.boolean().optional(),
  cooldownUntil: z.string().trim().min(1).nullable().optional(),
  cooldownDays: z.number().int().min(1).max(365).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

const updateMemorySchema = z.object({
  category: memoryCategorySchema.optional(),
  title: z.string().trim().min(1).max(120).optional(),
  content: z.string().trim().min(1).max(2000).optional(),
  structuredMeta: z.record(z.unknown()).nullable().optional(),
  isActive: z.boolean().optional(),
  cooldownUntil: z.string().trim().min(1).nullable().optional(),
  cooldownDays: z.number().int().min(1).max(365).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export function createMemoriesRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const category = c.req.query('category');
    const activeOnly = c.req.query('activeOnly') === 'true';

    let sql = `SELECT * FROM kitchen_memories`;
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (category && memoryCategorySchema.safeParse(category).success) {
      conditions.push(`category = ?`);
      params.push(category);
    }
    if (activeOnly) {
      conditions.push(`is_active = 1`);
    }
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY category ASC, sort_order ASC, created_at ASC`;

    const res = await c.env.DB.prepare(sql).bind(...params).all<MemoryRow>();
    return c.json({ memories: (res.results ?? []).map(mapMemoryRow) });
  });

  router.post('/', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = createMemorySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const id = data.id || generateId('mem');
    const cooldownUntil =
      data.cooldownUntil !== undefined
        ? data.cooldownUntil
        : data.cooldownDays
          ? addDaysToDate(getChinaDateString(0), data.cooldownDays)
          : null;

    let sortOrder = data.sortOrder;
    if (sortOrder === undefined) {
      const maxRow = await c.env.DB.prepare(
        `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM kitchen_memories`
      ).first<{ max_order: number }>();
      sortOrder = Number(maxRow?.max_order ?? 0) + 1;
    }

    await c.env.DB.prepare(
      `INSERT INTO kitchen_memories (
        id, category, title, content, structured_meta_json, is_active,
        cooldown_until, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        data.category,
        data.title,
        data.content,
        data.structuredMeta ? JSON.stringify(data.structuredMeta) : null,
        data.isActive === false ? 0 : 1,
        cooldownUntil,
        sortOrder,
        now,
        now
      )
      .run();

    const created = await c.env.DB.prepare(
      `SELECT * FROM kitchen_memories WHERE id = ?`
    )
      .bind(id)
      .first<MemoryRow>();

    return c.json({ memory: created ? mapMemoryRow(created) : null }, 201);
  });

  router.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await c.env.DB.prepare(
      `SELECT * FROM kitchen_memories WHERE id = ?`
    )
      .bind(id)
      .first<MemoryRow>();

    if (!existing) {
      return c.json({ error: '未找到该厨房记忆条目' }, 404);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = updateMemorySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const cooldownUntil =
      data.cooldownUntil !== undefined
        ? data.cooldownUntil
        : data.cooldownDays !== undefined
          ? addDaysToDate(getChinaDateString(0), data.cooldownDays)
          : existing.cooldown_until;

    await c.env.DB.prepare(
      `UPDATE kitchen_memories
       SET category = ?, title = ?, content = ?, structured_meta_json = ?,
           is_active = ?, cooldown_until = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        data.category ?? existing.category,
        data.title ?? existing.title,
        data.content ?? existing.content,
        data.structuredMeta !== undefined
          ? data.structuredMeta
            ? JSON.stringify(data.structuredMeta)
            : null
          : existing.structured_meta_json,
        data.isActive !== undefined ? (data.isActive ? 1 : 0) : existing.is_active,
        cooldownUntil,
        data.sortOrder ?? existing.sort_order,
        now,
        id
      )
      .run();

    const updated = await c.env.DB.prepare(
      `SELECT * FROM kitchen_memories WHERE id = ?`
    )
      .bind(id)
      .first<MemoryRow>();

    return c.json({ memory: updated ? mapMemoryRow(updated) : null });
  });

  router.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const res = await c.env.DB.prepare(`DELETE FROM kitchen_memories WHERE id = ?`)
      .bind(id)
      .run();

    if (!res.meta.changes) {
      return c.json({ error: '未找到该厨房记忆条目' }, 404);
    }

    return c.json({ ok: true, id });
  });

  return router;
}
