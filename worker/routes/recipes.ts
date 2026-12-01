import { Hono } from 'hono';
import { z } from 'zod';
import type { HonoAppEnv } from '../env';
import { generateId, mapRecipeRow, type RecipeRow } from '../db/mappers';

const mealCategorySchema = z.enum([
  'qiangguo_noodles',
  'steamed_noodles',
  'rice_bowl',
  'fried_rice',
  'tofu_porridge',
  'other',
]);

const imageKeySchema = z.enum(['noodles', 'stir_fry', 'tofu_porridge', 'kitchen']);

const stepPhaseSchema = z.enum(['prep', 'wok', 'rice_cooker', 'steam', 'plate']);

const cookingStepSchema = z.object({
  id: z.string().trim().min(1).optional(),
  phase: stepPhaseSchema.default('wok'),
  deviceLabel: z.string().trim().min(1).default('燃气灶+炒锅'),
  title: z.string().trim().min(1, '步骤标题不能为空'),
  detail: z.string().trim().min(1, '步骤详情不能为空'),
  durationSeconds: z.number().int().min(0).max(14400).default(120),
  parallelTip: z.string().trim().optional(),
});

const recipeIngredientSchema = z.object({
  inventoryItemId: z.string().trim().nullable().optional(),
  name: z.string().trim().min(1),
  amount: z.string().trim().default('适量'),
  optional: z.boolean().optional(),
});

const createRecipeSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  title: z.string().trim().min(1, '食谱名称不能为空').max(150),
  subtitle: z.string().trim().max(300).default(''),
  category: mealCategorySchema.default('other'),
  isFeaturedTonight: z.boolean().default(false),
  isFreshRotation: z.boolean().default(false),
  prepMinutes: z.number().int().min(0).max(240).default(5),
  cookMinutes: z.number().int().min(0).max(360).default(10),
  calories: z.number().int().min(0).max(3000).default(520),
  proteinGrams: z.number().int().min(0).max(300).default(22),
  imageKey: imageKeySchema.default('stir_fry'),
  coreEquipmentIds: z.array(z.string().trim().min(1)).default(['gas_stove', 'wok', 'knife']),
  existingCondimentIds: z.array(z.string().trim().min(1)).default([]),
  requiredAdditionIds: z.array(z.string().trim().min(1)).default([]),
  requiredIngredients: z.array(recipeIngredientSchema).default([]),
  flavorFormula: z.string().trim().max(1000).default(''),
  sauceDivisionNote: z.string().trim().max(1000).default(''),
  antiFailRule: z.string().trim().max(1000).default(''),
  soloPortionNote: z.string().trim().max(1000).default(''),
  steps: z.array(cookingStepSchema).default([]),
  rating: z.number().min(1).max(5).nullable().optional(),
});

const updateRecipeSchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  subtitle: z.string().trim().max(300).optional(),
  category: mealCategorySchema.optional(),
  isFeaturedTonight: z.boolean().optional(),
  isFreshRotation: z.boolean().optional(),
  prepMinutes: z.number().int().min(0).max(240).optional(),
  cookMinutes: z.number().int().min(0).max(360).optional(),
  calories: z.number().int().min(0).max(3000).optional(),
  proteinGrams: z.number().int().min(0).max(300).optional(),
  imageKey: imageKeySchema.optional(),
  coreEquipmentIds: z.array(z.string().trim().min(1)).optional(),
  existingCondimentIds: z.array(z.string().trim().min(1)).optional(),
  requiredAdditionIds: z.array(z.string().trim().min(1)).optional(),
  requiredIngredients: z.array(recipeIngredientSchema).optional(),
  flavorFormula: z.string().trim().max(1000).optional(),
  sauceDivisionNote: z.string().trim().max(1000).optional(),
  antiFailRule: z.string().trim().max(1000).optional(),
  soloPortionNote: z.string().trim().max(1000).optional(),
  steps: z.array(cookingStepSchema).optional(),
  rating: z.number().min(1).max(5).nullable().optional(),
  isArchived: z.boolean().optional(),
});

function normalizeSteps(
  recipeId: string,
  steps: Array<z.infer<typeof cookingStepSchema>>
) {
  return steps.map((step, idx) => ({
    ...step,
    id: step.id || `${recipeId}_step_${idx + 1}`,
  }));
}

export function createRecipesRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const category = c.req.query('category');
    const search = c.req.query('search')?.trim();
    const includeArchived = c.req.query('includeArchived') === 'true';

    let sql = `SELECT * FROM recipes`;
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!includeArchived) {
      conditions.push(`is_archived = 0`);
    }
    if (category && mealCategorySchema.safeParse(category).success) {
      conditions.push(`category = ?`);
      params.push(category);
    }
    if (search) {
      conditions.push(`(title LIKE ? OR subtitle LIKE ? OR flavor_formula LIKE ?)`);
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY is_featured_tonight DESC, category ASC, created_at ASC`;

    const res = await c.env.DB.prepare(sql).bind(...params).all<RecipeRow>();
    return c.json({ recipes: (res.results ?? []).map(mapRecipeRow) });
  });

  router.get('/:id', async (c) => {
    const id = c.req.param('id');
    const row = await c.env.DB.prepare(`SELECT * FROM recipes WHERE id = ?`)
      .bind(id)
      .first<RecipeRow>();

    if (!row) {
      return c.json({ error: '未找到该食谱' }, 404);
    }

    return c.json({ recipe: mapRecipeRow(row) });
  });

  router.post('/', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = createRecipeSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const id = data.id || generateId('dish');
    const steps = normalizeSteps(id, data.steps);

    await c.env.DB.prepare(
      `INSERT INTO recipes (
        id, title, subtitle, category, is_featured_tonight, is_fresh_rotation,
        prep_minutes, cook_minutes, calories, protein_grams, image_key,
        core_equipment_ids_json, existing_condiment_ids_json, required_addition_ids_json,
        required_ingredients_json, flavor_formula, sauce_division_note,
        anti_fail_rule, solo_portion_note, steps_json,
        rating, cook_count, last_cooked_at, is_archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 0, ?, ?)`
    )
      .bind(
        id,
        data.title,
        data.subtitle,
        data.category,
        data.isFeaturedTonight ? 1 : 0,
        data.isFreshRotation ? 1 : 0,
        data.prepMinutes,
        data.cookMinutes,
        data.calories,
        data.proteinGrams,
        data.imageKey,
        JSON.stringify(data.coreEquipmentIds),
        JSON.stringify(data.existingCondimentIds),
        JSON.stringify(data.requiredAdditionIds),
        JSON.stringify(data.requiredIngredients),
        data.flavorFormula,
        data.sauceDivisionNote,
        data.antiFailRule,
        data.soloPortionNote,
        JSON.stringify(steps),
        data.rating ?? null,
        now,
        now
      )
      .run();

    const created = await c.env.DB.prepare(`SELECT * FROM recipes WHERE id = ?`)
      .bind(id)
      .first<RecipeRow>();

    return c.json({ recipe: created ? mapRecipeRow(created) : null }, 201);
  });

  router.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await c.env.DB.prepare(`SELECT * FROM recipes WHERE id = ?`)
      .bind(id)
      .first<RecipeRow>();

    if (!existing) {
      return c.json({ error: '未找到该食谱' }, 404);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: '请求 JSON 格式错误' }, 400);
    }

    const parsed = updateRecipeSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || '参数校验失败', issues: parsed.error.issues },
        400
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `UPDATE recipes
       SET title = ?, subtitle = ?, category = ?, is_featured_tonight = ?,
           is_fresh_rotation = ?, prep_minutes = ?, cook_minutes = ?,
           calories = ?, protein_grams = ?, image_key = ?,
           core_equipment_ids_json = ?, existing_condiment_ids_json = ?,
           required_addition_ids_json = ?, required_ingredients_json = ?,
           flavor_formula = ?, sauce_division_note = ?, anti_fail_rule = ?,
           solo_portion_note = ?, steps_json = ?, rating = ?, is_archived = ?,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        data.title ?? existing.title,
        data.subtitle ?? existing.subtitle,
        data.category ?? existing.category,
        data.isFeaturedTonight !== undefined
          ? data.isFeaturedTonight
            ? 1
            : 0
          : existing.is_featured_tonight,
        data.isFreshRotation !== undefined
          ? data.isFreshRotation
            ? 1
            : 0
          : existing.is_fresh_rotation,
        data.prepMinutes ?? existing.prep_minutes,
        data.cookMinutes ?? existing.cook_minutes,
        data.calories ?? existing.calories,
        data.proteinGrams ?? existing.protein_grams,
        data.imageKey ?? existing.image_key,
        data.coreEquipmentIds !== undefined
          ? JSON.stringify(data.coreEquipmentIds)
          : existing.core_equipment_ids_json,
        data.existingCondimentIds !== undefined
          ? JSON.stringify(data.existingCondimentIds)
          : existing.existing_condiment_ids_json,
        data.requiredAdditionIds !== undefined
          ? JSON.stringify(data.requiredAdditionIds)
          : existing.required_addition_ids_json,
        data.requiredIngredients !== undefined
          ? JSON.stringify(data.requiredIngredients)
          : existing.required_ingredients_json,
        data.flavorFormula ?? existing.flavor_formula,
        data.sauceDivisionNote ?? existing.sauce_division_note,
        data.antiFailRule ?? existing.anti_fail_rule,
        data.soloPortionNote ?? existing.solo_portion_note,
        data.steps !== undefined
          ? JSON.stringify(normalizeSteps(id, data.steps))
          : existing.steps_json,
        data.rating !== undefined ? data.rating : existing.rating,
        data.isArchived !== undefined
          ? data.isArchived
            ? 1
            : 0
          : existing.is_archived,
        now,
        id
      )
      .run();

    const updated = await c.env.DB.prepare(`SELECT * FROM recipes WHERE id = ?`)
      .bind(id)
      .first<RecipeRow>();

    return c.json({ recipe: updated ? mapRecipeRow(updated) : null });
  });

  router.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const res = await c.env.DB.prepare(`DELETE FROM recipes WHERE id = ?`)
      .bind(id)
      .run();

    if (!res.meta.changes) {
      return c.json({ error: '未找到该食谱' }, 404);
    }

    return c.json({ ok: true, id });
  });

  return router;
}
