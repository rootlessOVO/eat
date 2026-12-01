import { Hono } from 'hono';
import { z } from 'zod';
import type { HonoAppEnv } from '../env';
import { mapMealPlanRow, type MealPlanRow } from '../db/mappers';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const mealTypeSchema = z.enum(['dinner', 'lunch', 'breakfast']);
const mealPlanModeSchema = z.enum(['cook', 'eat_out', 'skip']);
const ricePrepFlagSchema = z.enum([
  'cook_two_portions',
  'use_chilled_rice',
  'noodle_or_porridge',
]);

const upsertPlanItemSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  planDate: z.string().regex(dateRegex, '日期格式必须为 YYYY-MM-DD'),
  mealType: mealTypeSchema.default('dinner'),
  mode: mealPlanModeSchema.default('cook'),
  recipeId: z.string().trim().min(1).nullable().optional(),
  focusLabel: z.string().trim().max(200).optional(),
  prepChainNote: z.string().trim().max(1000).optional(),
  ricePrepFlag: ricePrepFlagSchema.optional(),
  completed: z.boolean().optional(),
});

const putMealPlansSchema = z.union([
  z.object({
    plans: z.array(upsertPlanItemSchema).min(1, '请至少提供一条饮食排期'),
  }),
  upsertPlanItemSchema,
]);

const patchMealPlanSchema = z.object({
  mode: mealPlanModeSchema.optional(),
  recipeId: z.string().trim().min(1).nullable().optional(),
  focusLabel: z.string().trim().max(200).optional(),
  prepChainNote: z.string().trim().max(1000).optional(),
  ricePrepFlag: ricePrepFlagSchema.optional(),
  completed: z.boolean().optional(),
});

export function createMealPlansRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const from = c.req.query('from')?.trim();
    const to = c.req.query('to')?.trim();

    let sql = `SELECT * FROM meal_plans`;
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (from && dateRegex.test(from)) {
      conditions.push(`plan_date >= ?`);
      params.push(from);
    }
    if (to && dateRegex.test(to)) {
      conditions.push(`plan_date <= ?`);
      params.push(to);
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY plan_date ASC, meal_type ASC`;

    const res = await c.env.DB.prepare(sql).bind(...params).all<MealPlanRow>();
    return c.json({ mealPlans: (res.results ?? []).map(mapMealPlanRow) });
  });

  router.put('/', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = putMealPlansSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const plans = 'plans' in parsed.data ? parsed.data.plans : [parsed.data];
    const now = new Date().toISOString();

    const upsertedRows: MealPlanRow[] = [];
    for (const plan of plans) {
      const mealType = plan.mealType ?? 'dinner';
      const existing = await c.env.DB.prepare(
        `SELECT * FROM meal_plans WHERE plan_date = ? AND meal_type = ?`
      )
        .bind(plan.planDate, mealType)
        .first<MealPlanRow>();

      const id = existing?.id || plan.id || `plan_${plan.planDate}_${mealType}`;
      const nextRecipeId =
        plan.mode !== 'cook'
          ? null
          : plan.recipeId !== undefined
            ? plan.recipeId
            : existing?.recipe_id ?? null;
      const nextFocusLabel = plan.focusLabel ?? existing?.focus_label ?? '';
      const nextPrepChainNote = plan.prepChainNote ?? existing?.prep_chain_note ?? '';
      const nextRicePrepFlag =
        plan.ricePrepFlag ?? existing?.rice_prep_flag ?? 'noodle_or_porridge';
      const nextCompleted =
        plan.completed !== undefined
          ? plan.completed
            ? 1
            : 0
          : existing?.completed ?? 0;

      await c.env.DB.prepare(
        `INSERT INTO meal_plans (
          id, plan_date, meal_type, mode, recipe_id, focus_label,
          prep_chain_note, rice_prep_flag, completed, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (plan_date, meal_type) DO UPDATE SET
          mode = excluded.mode,
          recipe_id = excluded.recipe_id,
          focus_label = excluded.focus_label,
          prep_chain_note = excluded.prep_chain_note,
          rice_prep_flag = excluded.rice_prep_flag,
          completed = excluded.completed,
          updated_at = excluded.updated_at`
      )
        .bind(
          id,
          plan.planDate,
          mealType,
          plan.mode,
          nextRecipeId,
          nextFocusLabel,
          nextPrepChainNote,
          nextRicePrepFlag,
          nextCompleted,
          existing?.created_at ?? now,
          now
        )
        .run();

      const saved = await c.env.DB.prepare(
        `SELECT * FROM meal_plans WHERE plan_date = ? AND meal_type = ?`
      )
        .bind(plan.planDate, mealType)
        .first<MealPlanRow>();

      if (saved) {
        upsertedRows.push(saved);
      }
    }

    return c.json({ mealPlans: upsertedRows.map(mapMealPlanRow) });
  });

  router.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await c.env.DB.prepare(`SELECT * FROM meal_plans WHERE id = ?`)
      .bind(id)
      .first<MealPlanRow>();

    if (!existing) {
      return c.json({ error: '未找到该饮食排期' }, 404);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = patchMealPlanSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const nextMode = data.mode ?? existing.mode;
    const nextRecipeId =
      nextMode !== 'cook'
        ? null
        : data.recipeId !== undefined
          ? data.recipeId
          : existing.recipe_id;

    await c.env.DB.prepare(
      `UPDATE meal_plans
       SET mode = ?, recipe_id = ?, focus_label = ?, prep_chain_note = ?,
           rice_prep_flag = ?, completed = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        nextMode,
        nextRecipeId,
        data.focusLabel ?? existing.focus_label,
        data.prepChainNote ?? existing.prep_chain_note,
        data.ricePrepFlag ?? existing.rice_prep_flag,
        data.completed !== undefined ? (data.completed ? 1 : 0) : existing.completed,
        now,
        id
      )
      .run();

    const updated = await c.env.DB.prepare(`SELECT * FROM meal_plans WHERE id = ?`)
      .bind(id)
      .first<MealPlanRow>();

    return c.json({ mealPlan: updated ? mapMealPlanRow(updated) : null });
  });

  router.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const res = await c.env.DB.prepare(`DELETE FROM meal_plans WHERE id = ?`)
      .bind(id)
      .run();

    if (!res.meta.changes) {
      return c.json({ error: '未找到该饮食排期' }, 404);
    }

    return c.json({ ok: true, id });
  });

  return router;
}
