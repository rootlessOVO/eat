import { Hono } from 'hono';
import { z } from 'zod';
import type { HonoAppEnv } from '../env';
import {
  generateId,
  getChinaDateString,
  mapInventoryRow,
  type InventoryRow,
} from '../db/mappers';

const inventoryCategorySchema = z.enum(['fresh', 'staple', 'condiment']);
const manageModeSchema = z.enum(['portion', 'status']);
const stockStatusSchema = z.enum(['plenty', 'low', 'out']);
const storageSchema = z.enum(['fridge', 'freezer', 'pantry']);
const prioritySchema = z.enum([
  'owned',
  'tier1_must',
  'tier2_upgrade',
  'tier3_pantry',
]);

const createInventorySchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, '食材或调料名称不能为空').max(150),
  category: inventoryCategorySchema,
  manageMode: manageModeSchema.optional(),
  quantity: z.number().min(0).nullable().optional(),
  unit: z.string().trim().max(30).nullable().optional(),
  stockStatus: stockStatusSchema.optional(),
  storage: storageSchema.optional(),
  inStock: z.boolean().optional(),
  onShoppingList: z.boolean().optional(),
  priority: prioritySchema.optional(),
  purchasedAt: z.string().trim().nullable().optional(),
  shelfLifeDays: z.number().int().min(1).max(3650).nullable().optional(),
  estimatedPrice: z.number().min(0).max(10000).default(0),
  spec: z.string().trim().max(300).default(''),
  note: z.string().trim().max(1000).default(''),
});

const updateInventorySchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  category: inventoryCategorySchema.optional(),
  manageMode: manageModeSchema.optional(),
  quantity: z.number().min(0).nullable().optional(),
  unit: z.string().trim().max(30).nullable().optional(),
  stockStatus: stockStatusSchema.optional(),
  storage: storageSchema.optional(),
  inStock: z.boolean().optional(),
  onShoppingList: z.boolean().optional(),
  priority: prioritySchema.optional(),
  purchasedAt: z.string().trim().nullable().optional(),
  shelfLifeDays: z.number().int().min(1).max(3650).nullable().optional(),
  estimatedPrice: z.number().min(0).max(10000).optional(),
  spec: z.string().trim().max(300).optional(),
  note: z.string().trim().max(1000).optional(),
});

const batchPurchaseSchema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1, '请至少选择一项要入库的食材'),
});

export function createInventoryRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const category = c.req.query('category');
    const inStock = c.req.query('inStock');
    const onShoppingList = c.req.query('onShoppingList');

    let sql = `SELECT * FROM inventory_items`;
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (category && inventoryCategorySchema.safeParse(category).success) {
      conditions.push(`category = ?`);
      params.push(category);
    }
    if (inStock === 'true' || inStock === 'false') {
      conditions.push(`in_stock = ?`);
      params.push(inStock === 'true' ? 1 : 0);
    }
    if (onShoppingList === 'true' || onShoppingList === 'false') {
      conditions.push(`on_shopping_list = ?`);
      params.push(onShoppingList === 'true' ? 1 : 0);
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY in_stock DESC, on_shopping_list DESC, category ASC, created_at ASC`;

    const res = await c.env.DB.prepare(sql).bind(...params).all<InventoryRow>();
    return c.json({ items: (res.results ?? []).map(mapInventoryRow) });
  });

  router.post('/batch-purchase', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = batchPurchaseSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const uniqueIds = Array.from(new Set(parsed.data.ids));
    const placeholders = uniqueIds.map(() => '?').join(', ');
    const existingRes = await c.env.DB.prepare(
      `SELECT * FROM inventory_items WHERE id IN (${placeholders})`
    )
      .bind(...uniqueIds)
      .all<InventoryRow>();

    const existingItems = existingRes.results ?? [];
    if (existingItems.length === 0) {
      return c.json({ items: [], updatedCount: 0 });
    }

    const today = getChinaDateString(0);
    const now = new Date().toISOString();

    const statements = existingItems.map((row) => {
      const nextQuantity =
        row.manage_mode === 'portion' && (row.quantity === null || row.quantity <= 0)
          ? 1
          : row.quantity;
      return c.env.DB.prepare(
        `UPDATE inventory_items
         SET in_stock = 1,
             on_shopping_list = 0,
             stock_status = 'plenty',
             quantity = ?,
             purchased_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).bind(nextQuantity, today, now, row.id);
    });

    await c.env.DB.batch(statements);

    const updatedRes = await c.env.DB.prepare(
      `SELECT * FROM inventory_items WHERE id IN (${placeholders})`
    )
      .bind(...uniqueIds)
      .all<InventoryRow>();

    const items = (updatedRes.results ?? []).map(mapInventoryRow);
    return c.json({ items, updatedCount: items.length });
  });

  router.post('/', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = createInventorySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const id = data.id || generateId('inv');

    const manageMode =
      data.manageMode ?? (data.category === 'condiment' ? 'status' : 'portion');
    const inStock = data.inStock ?? true;
    const onShoppingList = data.onShoppingList ?? !inStock;
    const stockStatus = data.stockStatus ?? (inStock ? 'plenty' : 'out');
    const storage =
      data.storage ?? (data.category === 'condiment' ? 'pantry' : 'fridge');
    const quantity =
      data.quantity !== undefined
        ? data.quantity
        : manageMode === 'portion' && inStock
          ? 1
          : null;
    const unit =
      data.unit !== undefined
        ? data.unit
        : manageMode === 'portion'
          ? '份'
          : null;
    const purchasedAt =
      data.purchasedAt !== undefined
        ? data.purchasedAt
        : inStock
          ? getChinaDateString(0)
          : null;
    const priority = data.priority ?? (inStock ? 'owned' : 'tier3_pantry');

    await c.env.DB.prepare(
      `INSERT INTO inventory_items (
        id, name, category, manage_mode, quantity, unit, stock_status,
        storage, in_stock, on_shopping_list, priority, purchased_at,
        shelf_life_days, estimated_price, spec, note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        data.name,
        data.category,
        manageMode,
        quantity,
        unit,
        stockStatus,
        storage,
        inStock ? 1 : 0,
        onShoppingList ? 1 : 0,
        priority,
        purchasedAt,
        data.shelfLifeDays ?? null,
        data.estimatedPrice,
        data.spec,
        data.note,
        now,
        now
      )
      .run();

    const created = await c.env.DB.prepare(
      `SELECT * FROM inventory_items WHERE id = ?`
    )
      .bind(id)
      .first<InventoryRow>();

    return c.json({ item: created ? mapInventoryRow(created) : null }, 201);
  });

  router.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await c.env.DB.prepare(
      `SELECT * FROM inventory_items WHERE id = ?`
    )
      .bind(id)
      .first<InventoryRow>();

    if (!existing) {
      return c.json({ error: '未找到该食材或调料条目' }, 404);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = updateInventorySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();

    const nextManageMode = data.manageMode ?? existing.manage_mode;
    let nextQuantity =
      data.quantity !== undefined ? data.quantity : existing.quantity;
    let nextInStock =
      data.inStock !== undefined ? (data.inStock ? 1 : 0) : existing.in_stock;
    let nextStockStatus = data.stockStatus ?? existing.stock_status;
    let nextPurchasedAt =
      data.purchasedAt !== undefined ? data.purchasedAt : existing.purchased_at;

    // Keep stock status consistent when transitioning into stock
    if (data.inStock === true && existing.in_stock === 0) {
      if (data.stockStatus === undefined && existing.stock_status === 'out') {
        nextStockStatus = 'plenty';
      }
      if (
        nextManageMode === 'portion' &&
        data.quantity === undefined &&
        (nextQuantity === null || nextQuantity <= 0)
      ) {
        nextQuantity = 1;
      }
      if (data.purchasedAt === undefined && !nextPurchasedAt) {
        nextPurchasedAt = getChinaDateString(0);
      }
    }

    if (data.quantity !== undefined && data.quantity !== null && data.quantity <= 0) {
      if (data.inStock === undefined) nextInStock = 0;
      if (data.stockStatus === undefined) nextStockStatus = 'out';
    }

    await c.env.DB.prepare(
      `UPDATE inventory_items
       SET name = ?, category = ?, manage_mode = ?, quantity = ?, unit = ?,
           stock_status = ?, storage = ?, in_stock = ?, on_shopping_list = ?,
           priority = ?, purchased_at = ?, shelf_life_days = ?,
           estimated_price = ?, spec = ?, note = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        data.name ?? existing.name,
        data.category ?? existing.category,
        nextManageMode,
        nextQuantity,
        data.unit !== undefined ? data.unit : existing.unit,
        nextStockStatus,
        data.storage ?? existing.storage,
        nextInStock,
        data.onShoppingList !== undefined
          ? data.onShoppingList
            ? 1
            : 0
          : existing.on_shopping_list,
        data.priority ?? existing.priority,
        nextPurchasedAt,
        data.shelfLifeDays !== undefined ? data.shelfLifeDays : existing.shelf_life_days,
        data.estimatedPrice ?? existing.estimated_price,
        data.spec ?? existing.spec,
        data.note ?? existing.note,
        now,
        id
      )
      .run();

    const updated = await c.env.DB.prepare(
      `SELECT * FROM inventory_items WHERE id = ?`
    )
      .bind(id)
      .first<InventoryRow>();

    return c.json({ item: updated ? mapInventoryRow(updated) : null });
  });

  router.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const res = await c.env.DB.prepare(`DELETE FROM inventory_items WHERE id = ?`)
      .bind(id)
      .run();

    if (!res.meta.changes) {
      return c.json({ error: '未找到该食材或调料条目' }, 404);
    }

    return c.json({ ok: true, id });
  });

  return router;
}
