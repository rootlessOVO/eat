import { Hono } from 'hono';
import { z } from 'zod';
import type { HonoAppEnv } from '../env';
import {
  generateId,
  mapEquipmentRow,
  type EquipmentRow,
} from '../db/mappers';

const equipmentStatusSchema = z.enum(['owned', 'wishlist', 'idle']);

const createEquipmentSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, '厨具名称不能为空').max(120),
  status: equipmentStatusSchema.default('owned'),
  spec: z.string().trim().max(300).default(''),
  capabilities: z.array(z.string().trim().min(1)).default([]),
  restrictions: z.array(z.string().trim().min(1)).default([]),
  usageTip: z.string().trim().max(1000).default(''),
  estimatedPrice: z.number().min(0).max(100000).default(0),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

const updateEquipmentSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  status: equipmentStatusSchema.optional(),
  spec: z.string().trim().max(300).optional(),
  capabilities: z.array(z.string().trim().min(1)).optional(),
  restrictions: z.array(z.string().trim().min(1)).optional(),
  usageTip: z.string().trim().max(1000).optional(),
  estimatedPrice: z.number().min(0).max(100000).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export function createEquipmentRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const res = await c.env.DB.prepare(
      `SELECT * FROM equipment ORDER BY sort_order ASC, created_at ASC`
    ).all<EquipmentRow>();
    return c.json({ equipment: (res.results ?? []).map(mapEquipmentRow) });
  });

  router.post('/', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = createEquipmentSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const id = data.id || generateId('eq');

    let sortOrder = data.sortOrder;
    if (sortOrder === undefined) {
      const maxRow = await c.env.DB.prepare(
        `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM equipment`
      ).first<{ max_order: number }>();
      sortOrder = Number(maxRow?.max_order ?? 0) + 1;
    }

    await c.env.DB.prepare(
      `INSERT INTO equipment (
        id, name, status, spec, capabilities_json, restrictions_json,
        usage_tip, estimated_price, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        data.name,
        data.status,
        data.spec,
        JSON.stringify(data.capabilities),
        JSON.stringify(data.restrictions),
        data.usageTip,
        data.estimatedPrice,
        sortOrder,
        now,
        now
      )
      .run();

    const created = await c.env.DB.prepare(`SELECT * FROM equipment WHERE id = ?`)
      .bind(id)
      .first<EquipmentRow>();

    return c.json({ item: created ? mapEquipmentRow(created) : null }, 201);
  });

  router.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await c.env.DB.prepare(`SELECT * FROM equipment WHERE id = ?`)
      .bind(id)
      .first<EquipmentRow>();

    if (!existing) {
      return c.json({ error: '未找到该厨具条目' }, 404);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = updateEquipmentSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `UPDATE equipment
       SET name = ?, status = ?, spec = ?, capabilities_json = ?,
           restrictions_json = ?, usage_tip = ?, estimated_price = ?,
           sort_order = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        data.name ?? existing.name,
        data.status ?? existing.status,
        data.spec ?? existing.spec,
        data.capabilities !== undefined
          ? JSON.stringify(data.capabilities)
          : existing.capabilities_json,
        data.restrictions !== undefined
          ? JSON.stringify(data.restrictions)
          : existing.restrictions_json,
        data.usageTip ?? existing.usage_tip,
        data.estimatedPrice ?? existing.estimated_price,
        data.sortOrder ?? existing.sort_order,
        now,
        id
      )
      .run();

    const updated = await c.env.DB.prepare(`SELECT * FROM equipment WHERE id = ?`)
      .bind(id)
      .first<EquipmentRow>();

    return c.json({ item: updated ? mapEquipmentRow(updated) : null });
  });

  router.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const res = await c.env.DB.prepare(`DELETE FROM equipment WHERE id = ?`)
      .bind(id)
      .run();

    if (!res.meta.changes) {
      return c.json({ error: '未找到该厨具条目' }, 404);
    }

    return c.json({ ok: true, id });
  });

  return router;
}
