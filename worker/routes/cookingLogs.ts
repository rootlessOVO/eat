import { Hono } from 'hono';
import { z } from 'zod';
import type { ConsumedInventoryDelta, CookingRating } from '../../shared/types';
import type { HonoAppEnv } from '../env';
import {
  addDaysToDate,
  generateId,
  getChinaDateString,
  mapCookingLogRow,
  type CookingLogRow,
  type InventoryRow,
  type MealPlanRow,
  type RecipeRow,
} from '../db/mappers';

const cookingRatingSchema = z.enum(['great', 'ok', 'fail']);
const stockStatusSchema = z.enum(['plenty', 'low', 'out']);

const deductionSchema = z.object({
  itemId: z.string().trim().min(1),
  deltaQuantity: z.number().min(0).optional(),
  newStockStatus: stockStatusSchema.optional(),
});

const createCookingLogSchema = z.object({
  recipeId: z.string().trim().min(1, '请选择要打卡的食谱'),
  cookedDate: z.string().trim().min(1).optional(),
  mealPlanId: z.string().trim().min(1).nullable().optional(),
  rating: cookingRatingSchema,
  notes: z.string().trim().max(2000).default(''),
  deductions: z.array(deductionSchema).default([]),
  addIronRule: z
    .object({
      title: z.string().trim().min(1, '铁律标题不能为空').max(120),
      content: z.string().trim().min(1, '铁律内容不能为空').max(2000),
    })
    .optional(),
  addCooldown: z
    .object({
      title: z.string().trim().min(1, '冷却菜品名称不能为空').max(120),
      days: z.number().int().min(1).max(180).default(14),
    })
    .optional(),
});

function ratingToScore(rating: CookingRating): number {
  switch (rating) {
    case 'great':
      return 5;
    case 'ok':
      return 4;
    case 'fail':
      return 2;
  }
}

export function createCookingLogsRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const rawLimit = Number(c.req.query('limit') ?? '30');
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(200, Math.floor(rawLimit)))
      : 30;

    const res = await c.env.DB.prepare(
      `SELECT * FROM cooking_logs ORDER BY cooked_at DESC, created_at DESC LIMIT ?`
    )
      .bind(limit)
      .all<CookingLogRow>();

    return c.json({ logs: (res.results ?? []).map(mapCookingLogRow) });
  });

  router.post('/', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = createCookingLogSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const recipe = await c.env.DB.prepare(`SELECT * FROM recipes WHERE id = ?`)
      .bind(data.recipeId)
      .first<RecipeRow>();

    if (!recipe) {
      return c.json({ error: '未找到对应的食谱' }, 404);
    }

    const now = new Date().toISOString();
    const todayDate = getChinaDateString(0);
    const cookedDateOnly =
      data.cookedDate && /^\d{4}-\d{2}-\d{2}/.test(data.cookedDate)
        ? data.cookedDate.slice(0, 10)
        : todayDate;
    const cookedAt = data.cookedDate || now;

    // Resolve meal plan to mark completed
    let targetMealPlanId: string | null = data.mealPlanId ?? null;
    if (!targetMealPlanId) {
      const matchedPlan = await c.env.DB.prepare(
        `SELECT id FROM meal_plans
         WHERE plan_date = ? AND recipe_id = ?
         ORDER BY CASE meal_type WHEN 'dinner' THEN 0 ELSE 1 END
         LIMIT 1`
      )
        .bind(cookedDateOnly, recipe.id)
        .first<Pick<MealPlanRow, 'id'>>();
      if (matchedPlan) {
        targetMealPlanId = matchedPlan.id;
      }
    }

    // Prepare inventory deductions
    const consumedItems: ConsumedInventoryDelta[] = [];
    const statements: D1PreparedStatement[] = [];

    for (const deduction of data.deductions) {
      const inv = await c.env.DB.prepare(
        `SELECT * FROM inventory_items WHERE id = ?`
      )
        .bind(deduction.itemId)
        .first<InventoryRow>();

      if (!inv) continue;

      let nextQuantity = inv.quantity;
      let nextInStock = inv.in_stock;
      let nextStockStatus = inv.stock_status;

      if (deduction.deltaQuantity !== undefined && deduction.deltaQuantity > 0) {
        const currentQty = inv.quantity ?? 0;
        const reduced = Math.max(
          0,
          Math.round((currentQty - deduction.deltaQuantity) * 100) / 100
        );
        nextQuantity = reduced;
        if (reduced <= 0) {
          nextInStock = 0;
          nextStockStatus = 'out';
        } else {
          nextInStock = 1;
          nextStockStatus =
            deduction.newStockStatus ?? (reduced <= 1 ? 'low' : inv.stock_status);
        }
      } else if (deduction.newStockStatus) {
        nextStockStatus = deduction.newStockStatus;
        if (deduction.newStockStatus === 'out') {
          nextInStock = 0;
          if (inv.manage_mode === 'portion') {
            nextQuantity = 0;
          }
        } else {
          nextInStock = 1;
        }
      }

      statements.push(
        c.env.DB.prepare(
          `UPDATE inventory_items
           SET quantity = ?, in_stock = ?, stock_status = ?, updated_at = ?
           WHERE id = ?`
        ).bind(nextQuantity, nextInStock, nextStockStatus, now, inv.id)
      );

      consumedItems.push({
        inventoryItemId: inv.id,
        name: inv.name,
        deltaQuantity: deduction.deltaQuantity,
        newStockStatus: nextStockStatus as ConsumedInventoryDelta['newStockStatus'],
      });
    }

    // Insert cooking log
    const logId = generateId('log');
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO cooking_logs (
          id, recipe_id, recipe_title, meal_plan_id, cooked_at,
          rating, notes, consumed_items_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        logId,
        recipe.id,
        recipe.title,
        targetMealPlanId,
        cookedAt,
        data.rating,
        data.notes,
        JSON.stringify(consumedItems),
        now
      )
    );

    // Update recipe stats (cook_count, last_cooked_at, average rating)
    const prevCount = Number(recipe.cook_count ?? 0);
    const nextCount = prevCount + 1;
    const score = ratingToScore(data.rating);
    const nextRating =
      recipe.rating !== null && recipe.rating !== undefined && prevCount > 0
        ? Math.round(((Number(recipe.rating) * prevCount + score) / nextCount) * 10) / 10
        : score;

    statements.push(
      c.env.DB.prepare(
        `UPDATE recipes
         SET cook_count = ?, last_cooked_at = ?, rating = ?, updated_at = ?
         WHERE id = ?`
      ).bind(nextCount, cookedDateOnly, nextRating, now, recipe.id)
    );

    // Mark matching meal plan completed
    if (targetMealPlanId) {
      statements.push(
        c.env.DB.prepare(
          `UPDATE meal_plans SET completed = 1, updated_at = ? WHERE id = ?`
        ).bind(now, targetMealPlanId)
      );
    }

    // Optional new iron rule / cooldown memories
    const createdMemoryIds: string[] = [];
    if (data.addIronRule || data.addCooldown) {
      const maxRow = await c.env.DB.prepare(
        `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM kitchen_memories`
      ).first<{ max_order: number }>();
      let nextOrder = Number(maxRow?.max_order ?? 0) + 1;

      if (data.addIronRule) {
        const ruleId = generateId('rule');
        createdMemoryIds.push(ruleId);
        statements.push(
          c.env.DB.prepare(
            `INSERT INTO kitchen_memories (
              id, category, title, content, structured_meta_json, is_active,
              cooldown_until, sort_order, created_at, updated_at
            ) VALUES (?, 'iron_rule', ?, ?, ?, 1, NULL, ?, ?, ?)`
          ).bind(
            ruleId,
            data.addIronRule.title,
            data.addIronRule.content,
            JSON.stringify({ sourceRecipeId: recipe.id, sourceLogId: logId }),
            nextOrder++,
            now,
            now
          )
        );
      }

      if (data.addCooldown) {
        const cooldownId = generateId('cooldown');
        const cooldownUntil = addDaysToDate(cookedDateOnly, data.addCooldown.days);
        createdMemoryIds.push(cooldownId);
        statements.push(
          c.env.DB.prepare(
            `INSERT INTO kitchen_memories (
              id, category, title, content, structured_meta_json, is_active,
              cooldown_until, sort_order, created_at, updated_at
            ) VALUES (?, 'cooldown', ?, ?, ?, 1, ?, ?, ?, ?)`
          ).bind(
            cooldownId,
            data.addCooldown.title,
            `做饭复盘标记吃腻冷却 ${data.addCooldown.days} 天（至 ${cooldownUntil}）`,
            JSON.stringify({
              sourceRecipeId: recipe.id,
              sourceLogId: logId,
              days: data.addCooldown.days,
            }),
            cooldownUntil,
            nextOrder++,
            now,
            now
          )
        );
      }
    }

    await c.env.DB.batch(statements);

    const createdLog = await c.env.DB.prepare(
      `SELECT * FROM cooking_logs WHERE id = ?`
    )
      .bind(logId)
      .first<CookingLogRow>();

    return c.json(
      {
        log: createdLog ? mapCookingLogRow(createdLog) : null,
        createdMemoryIds,
      },
      201
    );
  });

  return router;
}
