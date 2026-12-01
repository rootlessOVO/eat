import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { AiMessage, AiSession, ToolProposalItem } from '../../shared/types';
import { buildKitchenSystemPrompt } from './context';
import {
  executeReadOnlyTool,
  executeWriteProposal,
  resolveAiRuntimeConfig,
} from './executor';
import { createAiRoutes } from '../routes/ai';
import type { WorkerBindings } from '../env';

const SCHEMA_SQL = readFileSync(resolve(process.cwd(), 'db/schema.sql'), 'utf-8');

function toChinaDate(offsetDays: number = 0): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  return new Date(Date.now() + chinaOffsetMs + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Lightweight Cloudflare D1-compatible adapter backed by Node 24's built-in `node:sqlite`.
 * Executes real SQLite SQL against the canonical `db/schema.sql`.
 */
function createInMemoryD1(): { db: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);

  const createStatement = (sql: string, boundParams: SQLInputValue[] = []) => {
    const stmtObj = {
      bind(...values: unknown[]) {
        const normalized = values.map((v) =>
          v === undefined ? null : (v as SQLInputValue)
        );
        return createStatement(sql, normalized);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const prepared = sqlite.prepare(sql);
        const row = prepared.get(...boundParams) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) {
          return (row[colName] as T) ?? null;
        }
        return { ...row } as T;
      },
      async all<T = Record<string, unknown>>() {
        const prepared = sqlite.prepare(sql);
        const rows = prepared.all(...boundParams) as Record<string, unknown>[];
        return {
          results: rows.map((r) => ({ ...r })) as T[],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      },
      async run() {
        const prepared = sqlite.prepare(sql);
        const info = prepared.run(...boundParams);
        return {
          results: [],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: Number(info.changes),
            last_row_id: Number(info.lastInsertRowid),
            changed_db: Number(info.changes) > 0,
            changes: Number(info.changes),
          },
        };
      },
    };
    return stmtObj;
  };

  const db = {
    prepare(sql: string) {
      return createStatement(sql);
    },
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;

  return { db, sqlite };
}

function seedFixtureData(sqlite: DatabaseSync): void {
  const now = new Date().toISOString();
  const today = toChinaDate(0);
  const threeDaysAgo = toChinaDate(-3);
  const yesterday = toChinaDate(-1);
  const tomorrow = toChinaDate(1);
  const nextWeek = toChinaDate(10);

  // Equipment
  sqlite
    .prepare(
      `INSERT INTO equipment (id, name, status, spec, capabilities_json, restrictions_json, usage_tip, estimated_price, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'wok',
      '苏泊尔32cm铁锅',
      'owned',
      '32cm',
      JSON.stringify(['猛火快炒', '炝锅煮面']),
      JSON.stringify([]),
      '热锅冷油',
      150,
      1,
      now,
      now
    );

  sqlite
    .prepare(
      `INSERT INTO equipment (id, name, status, spec, capabilities_json, restrictions_json, usage_tip, estimated_price, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'air_fryer',
      '空气炸锅',
      'owned',
      '4L',
      JSON.stringify(['复热干粮']),
      JSON.stringify(['严禁用空气炸锅解冻生冻肉']),
      '垫烘焙纸',
      200,
      2,
      now,
      now
    );

  // Memories (including 1 active cooldown + 1 expired cooldown)
  const memInsert = sqlite.prepare(
    `INSERT INTO kitchen_memories (id, category, title, content, structured_meta_json, is_active, cooldown_until, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  memInsert.run('mem_taboo_1', 'taboo', '严禁煎蛋', '煮面绝不放煎蛋荷包蛋', null, 1, null, 1, now, now);
  memInsert.run('mem_pref_1', 'preference', '咸鲜微辣', '偏爱中式家常咸鲜微辣', null, 1, null, 2, now, now);
  memInsert.run('mem_sauce_1', 'sauce_guide', '家传干果香酥辣椒酱', '关火点睛拌匀，绝不早下热锅', null, 1, null, 3, now, now);
  memInsert.run('mem_rule_1', 'iron_rule', '番茄绝不加白糖', '普罗旺斯番茄+沙司自带清甜', null, 1, null, 4, now, now);
  memInsert.run('mem_cd_active', 'cooldown', '五花肉烧土豆', '近期吃够了，暂不推荐', null, 1, nextWeek, 5, now, now);
  memInsert.run('mem_cd_expired', 'cooldown', '已过期冷却菜', '冷却期已过不应展示', null, 1, yesterday, 6, now, now);

  // Inventory (1 expiring fresh, 1 low condiment, 1 shopping list item)
  const invInsert = sqlite.prepare(
    `INSERT INTO inventory_items (
      id, name, category, manage_mode, quantity, unit, stock_status, storage,
      in_stock, on_shopping_list, priority, purchased_at, shelf_life_days,
      estimated_price, spec, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  invInsert.run(
    'inv_cabbage',
    '娃娃菜',
    'fresh',
    'portion',
    1,
    '颗',
    'plenty',
    'fridge',
    1,
    0,
    'owned',
    threeDaysAgo,
    4, // purchased 3 days ago, shelf life 4 days -> 1 day left (expiring!)
    5.9,
    '盒马装',
    '',
    now,
    now
  );
  invInsert.run(
    'inv_tofu',
    '老豆腐',
    'fresh',
    'portion',
    1,
    '盒',
    'plenty',
    'fridge',
    1,
    0,
    'owned',
    today,
    5,
    4.5,
    '400g',
    '',
    now,
    now
  );
  invInsert.run(
    'inv_duojiao',
    '川娃子蒜蓉剁椒酱',
    'condiment',
    'status',
    null,
    null,
    'low',
    'fridge',
    1,
    0,
    'owned',
    today,
    null,
    12.9,
    '240g',
    '',
    now,
    now
  );
  invInsert.run(
    'inv_noodle_buy',
    '鲜湿韭叶面',
    'staple',
    'portion',
    null,
    '袋',
    'out',
    'fridge',
    0,
    1,
    'tier1_must',
    null,
    3,
    6.9,
    '300g',
    '',
    now,
    now
  );

  // Recipes
  const recipeInsert = sqlite.prepare(
    `INSERT INTO recipes (
      id, title, subtitle, category, is_featured_tonight, is_fresh_rotation,
      prep_minutes, cook_minutes, calories, protein_grams, image_key,
      core_equipment_ids_json, existing_condiment_ids_json, required_addition_ids_json,
      required_ingredients_json, flavor_formula, sauce_division_note,
      anti_fail_rule, solo_portion_note, steps_json,
      rating, cook_count, last_cooked_at, is_archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  recipeInsert.run(
    'recipe_tofu',
    '葱烧剁椒虎皮老豆腐',
    '外焦里嫩下饭王',
    'tofu_porridge',
    1,
    0,
    5,
    12,
    480,
    28,
    'tofu_porridge',
    JSON.stringify(['wok']),
    JSON.stringify(['inv_duojiao']),
    JSON.stringify(['inv_tofu']),
    JSON.stringify([
      { inventoryItemId: 'inv_tofu', name: '老豆腐', amount: '250g', optional: false },
      { inventoryItemId: 'inv_duojiao', name: '川娃子蒜蓉剁椒酱', amount: '1勺', optional: false },
    ]),
    '剁椒1勺 + 生抽1勺 + 少许清水焖收汁',
    '剁椒酱入锅炒香提底',
    '老豆腐吸干水分中小火煎至两面金黄',
    '半盒老豆腐配一碗米饭刚好',
    JSON.stringify([
      {
        id: 'step_1',
        phase: 'wok',
        deviceLabel: '铁锅',
        title: '煎虎皮',
        detail: '中小火煎至两面金黄',
        durationSeconds: 240,
      },
    ]),
    5,
    3,
    yesterday,
    0,
    now,
    now
  );

  recipeInsert.run(
    'recipe_noodle',
    '河南无糖茄汁炝锅面',
    '15分钟暖胃快手面',
    'qiangguo_noodles',
    0,
    0,
    5,
    10,
    540,
    22,
    'noodles',
    JSON.stringify(['wok']),
    JSON.stringify([]),
    JSON.stringify(['inv_noodle_buy']),
    JSON.stringify([
      { inventoryItemId: 'inv_noodle_buy', name: '鲜湿韭叶面', amount: '150g', optional: false },
    ]),
    '普罗旺斯番茄 + 盒马番茄沙司1勺，绝不加白糖',
    '出锅淋干果辣椒酱',
    '绝不放煎蛋',
    '一人份面150g',
    JSON.stringify([]),
    null,
    1,
    null,
    0,
    now,
    now
  );

  // Upcoming meal plan & recent cooking log
  sqlite
    .prepare(
      `INSERT INTO meal_plans (id, plan_date, meal_type, mode, recipe_id, focus_label, prep_chain_note, rice_prep_flag, completed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run('plan_tomorrow', tomorrow, 'dinner', 'cook', 'recipe_tofu', '消耗老豆腐', '今晚多蒸一份米饭', 'cook_two_portions', 0, now, now);

  sqlite
    .prepare(
      `INSERT INTO cooking_logs (id, recipe_id, recipe_title, meal_plan_id, cooked_at, rating, notes, consumed_items_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run('log_1', 'recipe_tofu', '葱烧剁椒虎皮老豆腐', null, `${yesterday}T19:30:00Z`, 'great', '焦香微辣非常成功', '[]', now);
}

describe('buildKitchenSystemPrompt', () => {
  let db: D1Database;
  let sqlite: DatabaseSync;

  beforeEach(() => {
    const setup = createInMemoryD1();
    db = setup.db;
    sqlite = setup.sqlite;
    seedFixtureData(sqlite);
  });

  it('compiles memories, equipment limits, expiring fridge alerts, plans, logs, and active context', async () => {
    const prompt = await buildKitchenSystemPrompt(db, {
      activeView: 'today',
      activeRecipeId: 'recipe_tofu',
    });

    // Core sections & memories
    assert.ok(prompt.includes('严禁煎蛋'));
    assert.ok(prompt.includes('家传干果香酥辣椒酱'));
    assert.ok(prompt.includes('番茄绝不加白糖'));
    assert.ok(prompt.includes('五花肉烧土豆'));
    // Expired cooldown must be excluded
    assert.ok(!prompt.includes('已过期冷却菜'));
    // Equipment restriction
    assert.ok(prompt.includes('严禁用空气炸锅解冻生冻肉'));
    // Expiring item + low condiment + shopping list
    assert.ok(prompt.includes('临期/优先消耗'));
    assert.ok(prompt.includes('娃娃菜'));
    assert.ok(prompt.includes('川娃子蒜蓉剁椒酱【偏少】'));
    assert.ok(prompt.includes('鲜湿韭叶面'));
    // Upcoming plan + recent log + recipe index + active context
    assert.ok(prompt.includes('消耗老豆腐'));
    assert.ok(prompt.includes('焦香微辣非常成功'));
    assert.ok(prompt.includes('[recipe_tofu] 葱烧剁椒虎皮老豆腐'));
    assert.ok(prompt.includes('今日开火'));
    assert.ok(prompt.includes('正在查看食谱：葱烧剁椒虎皮老豆腐'));
  });
});

describe('resolveAiRuntimeConfig', () => {
  it('falls back to env defaults and overrides fields from app_settings', async () => {
    const { db, sqlite } = createInMemoryD1();
    const env: WorkerBindings = {
      DB: db,
      AI_BASE_URL: 'https://env-relay.example.com/v1',
      AI_API_KEY: 'sk-env-key',
      AI_MODEL: 'deepseek-chat',
      AI_VISION_MODEL: 'gemini-2.5-flash',
      AI_MODEL_PRESETS: 'deepseek-chat,gemini-2.5-flash,gpt-4o-mini',
    };

    const fromEnv = await resolveAiRuntimeConfig(db, env);
    assert.equal(fromEnv.baseUrl, 'https://env-relay.example.com/v1');
    assert.equal(fromEnv.apiKey, 'sk-env-key');
    assert.equal(fromEnv.defaultModel, 'deepseek-chat');

    sqlite
      .prepare(`INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)`)
      .run(
        'ai_relay_settings',
        JSON.stringify({
          baseUrl: 'https://db-relay.example.com/v1/',
          apiKey: 'sk-db-override',
          defaultModel: 'gpt-4o-mini',
          modelPresets: ['gpt-4o-mini', 'deepseek-reasoner'],
        }),
        new Date().toISOString()
      );

    const fromDb = await resolveAiRuntimeConfig(db, env);
    assert.equal(fromDb.baseUrl, 'https://db-relay.example.com/v1');
    assert.equal(fromDb.apiKey, 'sk-db-override');
    assert.equal(fromDb.defaultModel, 'gpt-4o-mini');
    assert.equal(fromDb.visionModel, 'gemini-2.5-flash'); // fell back cleanly to env
    assert.deepEqual(fromDb.modelPresets, ['gpt-4o-mini', 'deepseek-reasoner']);
  });
});

describe('executeReadOnlyTool', () => {
  let db: D1Database;

  beforeEach(() => {
    const setup = createInMemoryD1();
    db = setup.db;
    seedFixtureData(setup.sqlite);
  });

  it('retrieves recipe details with readiness check via get_recipe_detail', async () => {
    const res = (await executeReadOnlyTool(db, 'get_recipe_detail', {
      recipeId: 'recipe_tofu',
    })) as {
      found: boolean;
      recipe: { title: string; readyToCook: boolean; equipmentNames: string[]; steps: unknown[] };
    };

    assert.equal(res.found, true);
    assert.equal(res.recipe.title, '葱烧剁椒虎皮老豆腐');
    assert.equal(res.recipe.readyToCook, true);
    assert.deepEqual(res.recipe.equipmentNames, ['苏泊尔32cm铁锅']);
    assert.equal(res.recipe.steps.length, 1);
  });

  it('filters recipes by query, category, maxMinutes, and onlyReady via search_recipes', async () => {
    const readyOnly = (await executeReadOnlyTool(db, 'search_recipes', {
      onlyReady: true,
    })) as { total: number; recipes: Array<{ id: string }> };

    assert.equal(readyOnly.total, 1);
    assert.equal(readyOnly.recipes[0].id, 'recipe_tofu');

    const fastNoodles = (await executeReadOnlyTool(db, 'search_recipes', {
      category: 'qiangguo_noodles',
      maxMinutes: 15,
      query: '茄汁',
    })) as { total: number; recipes: Array<{ id: string; readyToCook: boolean }> };

    assert.equal(fastNoodles.total, 1);
    assert.equal(fastNoodles.recipes[0].id, 'recipe_noodle');
    assert.equal(fastNoodles.recipes[0].readyToCook, false);
  });
});

describe('executeWriteProposal (all 8 write tools)', () => {
  let db: D1Database;
  let sqlite: DatabaseSync;

  beforeEach(() => {
    const setup = createInMemoryD1();
    db = setup.db;
    sqlite = setup.sqlite;
    seedFixtureData(sqlite);
  });

  it('executes upsert_inventory_items and delete_inventory_items cleanly', async () => {
    const upsertRes = await executeWriteProposal(db, {
      id: 'p1',
      toolName: 'upsert_inventory_items',
      summary: '入库口蘑并更新娃娃菜为2颗',
      status: 'pending',
      args: {
        items: [
          {
            name: '口蘑',
            category: 'fresh',
            quantity: 1,
            unit: '盒',
            storage: 'fridge',
            inStock: true,
            shelfLifeDays: 3,
            estimatedPrice: 8.9,
          },
          {
            name: '娃娃菜',
            category: 'fresh',
            quantity: 2,
            unit: '颗',
          },
        ],
        summary: '入库口蘑并更新娃娃菜为2颗',
      },
    });

    assert.equal(upsertRes.ok, true);
    assert.ok(upsertRes.resultMessage.includes('新增 1 项'));
    assert.ok(upsertRes.resultMessage.includes('更新 1 项'));

    const cabbage = sqlite
      .prepare(`SELECT quantity FROM inventory_items WHERE id = 'inv_cabbage'`)
      .get() as { quantity: number };
    assert.equal(cabbage.quantity, 2);

    const mushroom = sqlite
      .prepare(`SELECT id, name, in_stock FROM inventory_items WHERE name = '口蘑'`)
      .get() as { id: string; name: string; in_stock: number };
    assert.equal(mushroom.in_stock, 1);

    const delRes = await executeWriteProposal(db, {
      id: 'p2',
      toolName: 'delete_inventory_items',
      summary: '删除已用完的娃娃菜和口蘑',
      status: 'pending',
      args: {
        ids: ['inv_cabbage'],
        names: ['口蘑'],
        summary: '删除已用完的娃娃菜和口蘑',
      },
    });

    assert.equal(delRes.ok, true);
    assert.ok(delRes.resultMessage.includes('2 条'));
    const count = sqlite
      .prepare(`SELECT COUNT(*) as c FROM inventory_items WHERE name IN ('娃娃菜', '口蘑')`)
      .get() as { c: number };
    assert.equal(count.c, 0);
  });

  it('executes create_recipe, update_recipe, and delete_recipe cleanly', async () => {
    const createRes = await executeWriteProposal(db, {
      id: 'p_create',
      toolName: 'create_recipe',
      summary: '新增蒜苗炒豆干',
      status: 'pending',
      args: {
        title: '蒜苗炒香干',
        subtitle: '10分钟快手咸鲜下饭菜',
        category: 'rice_bowl',
        prepMinutes: 4,
        cookMinutes: 6,
        calories: 460,
        proteinGrams: 26,
        flavorFormula: '生抽1勺 + 老抽半勺 + 少许蒜蓉剁椒',
        sauceDivisionNote: '关火后点半勺家传干果辣椒酱',
        antiFailRule: '香干切薄片先小火煸出香气再下蒜苗',
        soloPortionNote: '2块香干+2根蒜苗刚好一顿',
        requiredEquipmentNames: ['铁锅'],
        requiredIngredients: [
          { name: '香干', amount: '2块' },
          { name: '蒜苗', amount: '2根' },
        ],
        steps: [
          {
            phase: 'prep',
            deviceLabel: '菜板',
            title: '切配',
            detail: '香干切片，蒜苗斜切段',
            durationSeconds: 180,
          },
          {
            phase: 'wok',
            deviceLabel: '铁锅',
            title: '大火快炒',
            detail: '煸香香干后下蒜苗翻炒30秒出锅',
            durationSeconds: 180,
          },
        ],
        summary: '新增蒜苗炒豆干',
      },
    });

    assert.equal(createRes.ok, true);
    const created = sqlite
      .prepare(`SELECT id, title, core_equipment_ids_json, steps_json FROM recipes WHERE title = '蒜苗炒香干'`)
      .get() as { id: string; title: string; core_equipment_ids_json: string; steps_json: string };
    assert.ok(created);
    assert.deepEqual(JSON.parse(created.core_equipment_ids_json), ['wok']);
    const steps = JSON.parse(created.steps_json) as Array<{ id: string }>;
    assert.equal(steps.length, 2);
    assert.ok(steps[0].id.startsWith(created.id));

    const updateRes = await executeWriteProposal(db, {
      id: 'p_update',
      toolName: 'update_recipe',
      summary: '微调蒜苗炒香干味型',
      status: 'pending',
      args: {
        recipeId: created.id,
        patch: {
          flavorFormula: '生抽1勺 + 味千虾粉少许 + 少许剁椒',
          cookMinutes: 5,
        },
        summary: '微调蒜苗炒香干味型',
      },
    });
    assert.equal(updateRes.ok, true);
    const updated = sqlite
      .prepare(`SELECT flavor_formula, cook_minutes FROM recipes WHERE id = ?`)
      .get(created.id) as { flavor_formula: string; cook_minutes: number };
    assert.equal(updated.cook_minutes, 5);
    assert.ok(updated.flavor_formula.includes('味千虾粉'));

    const deleteRes = await executeWriteProposal(db, {
      id: 'p_del',
      toolName: 'delete_recipe',
      summary: '删除测试食谱',
      status: 'pending',
      args: {
        recipeId: created.id,
        title: '蒜苗炒香干',
        summary: '删除测试食谱',
      },
    });
    assert.equal(deleteRes.ok, true);
    const afterDel = sqlite.prepare(`SELECT id FROM recipes WHERE id = ?`).get(created.id);
    assert.equal(afterDel, undefined);
  });

  it('executes upsert_meal_plan with fuzzy recipeTitle matching and date upsert', async () => {
    const targetDate = toChinaDate(2);
    const tomorrow = toChinaDate(1);

    const res = await executeWriteProposal(db, {
      id: 'p_plan',
      toolName: 'upsert_meal_plan',
      summary: '排两天晚饭',
      status: 'pending',
      args: {
        plans: [
          {
            planDate: targetDate,
            mealType: 'dinner',
            mode: 'cook',
            recipeTitle: '茄汁炝锅面',
            focusLabel: '15分钟快手面',
            prepChainNote: '无需蒸饭',
          },
          {
            planDate: tomorrow,
            mealType: 'dinner',
            mode: 'eat_out',
            focusLabel: '和朋友聚餐',
          },
        ],
        summary: '排两天晚饭',
      },
    });

    assert.equal(res.ok, true);
    const newPlan = sqlite
      .prepare(`SELECT mode, recipe_id, focus_label FROM meal_plans WHERE plan_date = ? AND meal_type = 'dinner'`)
      .get(targetDate) as { mode: string; recipe_id: string | null; focus_label: string };
    assert.equal(newPlan.mode, 'cook');
    assert.equal(newPlan.recipe_id, 'recipe_noodle');

    const updatedTomorrow = sqlite
      .prepare(`SELECT mode, recipe_id, focus_label FROM meal_plans WHERE plan_date = ? AND meal_type = 'dinner'`)
      .get(tomorrow) as { mode: string; recipe_id: string | null; focus_label: string };
    assert.equal(updatedTomorrow.mode, 'eat_out');
    assert.equal(updatedTomorrow.recipe_id, null);
    assert.equal(updatedTomorrow.focus_label, '和朋友聚餐');
  });

  it('executes upsert_kitchen_memory (with cooldownDays) and upsert_equipment', async () => {
    const memRes = await executeWriteProposal(db, {
      id: 'p_mem',
      toolName: 'upsert_kitchen_memory',
      summary: '将番茄炒蛋加入吃腻冷却期10天',
      status: 'pending',
      args: {
        category: 'cooldown',
        title: '番茄炒蛋',
        content: '连吃两天先歇 10 天',
        cooldownDays: 10,
        summary: '将番茄炒蛋加入吃腻冷却期10天',
      },
    });
    assert.equal(memRes.ok, true);
    const mem = sqlite
      .prepare(`SELECT cooldown_until, is_active FROM kitchen_memories WHERE title = '番茄炒蛋'`)
      .get() as { cooldown_until: string; is_active: number };
    assert.equal(mem.is_active, 1);
    assert.equal(mem.cooldown_until, toChinaDate(10));

    const eqRes = await executeWriteProposal(db, {
      id: 'p_eq',
      toolName: 'upsert_equipment',
      summary: '新增电蒸锅到待购清单',
      status: 'pending',
      args: {
        name: '小熊电蒸锅',
        status: 'wishlist',
        spec: '双层透明',
        capabilities: '清蒸鲜面；蒸杂粮',
        restrictions: '干烧报警需及时加水',
        usageTip: '一次蒸2人份不串味',
        summary: '新增电蒸锅到待购清单',
      },
    });
    assert.equal(eqRes.ok, true);
    const eq = sqlite
      .prepare(`SELECT status, capabilities_json, restrictions_json FROM equipment WHERE name = '小熊电蒸锅'`)
      .get() as { status: string; capabilities_json: string; restrictions_json: string };
    assert.equal(eq.status, 'wishlist');
    assert.deepEqual(JSON.parse(eq.capabilities_json), ['清蒸鲜面', '蒸杂粮']);
    assert.deepEqual(JSON.parse(eq.restrictions_json), ['干烧报警需及时加水']);
  });
});

describe('createAiRoutes - sessions and idempotent proposal apply', () => {
  it('supports session CRUD and idempotent POST /messages/:id/proposals/apply', async () => {
    const { db, sqlite } = createInMemoryD1();
    seedFixtureData(sqlite);

    const app = createAiRoutes();
    const env: WorkerBindings = { DB: db };

    // 1. Create session
    const createRes = await app.request(
      'http://localhost/sessions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '今晚清冰箱' }),
      },
      env
    );
    assert.equal(createRes.status, 201);
    const { session } = (await createRes.json()) as { session: AiSession };
    assert.equal(session.title, '今晚清冰箱');

    // 2. List sessions
    const listRes = await app.request('http://localhost/sessions', { method: 'GET' }, env);
    assert.equal(listRes.status, 200);
    const { sessions } = (await listRes.json()) as { sessions: AiSession[] };
    assert.equal(sessions.length, 1);

    // 3. Seed an assistant message with 2 pending proposals
    const proposals: ToolProposalItem[] = [
      {
        id: 'prop_ok',
        toolName: 'upsert_inventory_items',
        summary: '入库西兰花',
        args: {
          items: [{ name: '西兰花', category: 'fresh', quantity: 1, unit: '颗' }],
          summary: '入库西兰花',
        },
        status: 'pending',
      },
      {
        id: 'prop_reject',
        toolName: 'delete_recipe',
        summary: '删除老豆腐食谱',
        args: { recipeId: 'recipe_tofu', summary: '删除老豆腐食谱' },
        status: 'pending',
      },
    ];

    sqlite
      .prepare(
        `INSERT INTO ai_messages (id, session_id, role, content, tool_proposals_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run('msg_1', session.id, 'assistant', '请确认以下操作', JSON.stringify(proposals), new Date().toISOString());

    // 4. Apply approve + reject
    const applyRes = await app.request(
      'http://localhost/messages/msg_1/proposals/apply',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approvedIds: ['prop_ok'],
          rejectedIds: ['prop_reject'],
        }),
      },
      env
    );
    assert.equal(applyRes.status, 200);
    const applyData = (await applyRes.json()) as {
      message: AiMessage;
      results: Array<{ id: string; status: string; resultMessage: string }>;
    };
    assert.equal(applyData.results.length, 2);
    assert.equal(applyData.message.toolProposals?.[0].status, 'confirmed');
    assert.equal(applyData.message.toolProposals?.[1].status, 'rejected');

    // Verify DB mutation happened for approved item, NOT for rejected item
    const broccoli = sqlite.prepare(`SELECT name FROM inventory_items WHERE name = '西兰花'`).get();
    assert.ok(broccoli);
    const tofuRecipe = sqlite.prepare(`SELECT id FROM recipes WHERE id = 'recipe_tofu'`).get();
    assert.ok(tofuRecipe);

    // 5. Re-applying same approvedIds must be idempotent (no duplicate error / no re-execution)
    const reapplyRes = await app.request(
      'http://localhost/messages/msg_1/proposals/apply',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvedIds: ['prop_ok'] }),
      },
      env
    );
    assert.equal(reapplyRes.status, 200);
    const reapplyData = (await reapplyRes.json()) as {
      results: Array<{ id: string; status: string }>;
    };
    assert.equal(reapplyData.results[0].status, 'confirmed');

    // 6. Delete session cleans up messages too
    const delRes = await app.request(
      `http://localhost/sessions/${session.id}`,
      { method: 'DELETE' },
      env
    );
    assert.equal(delRes.status, 200);
    const msgsAfterDel = await app.request(
      `http://localhost/sessions/${session.id}/messages`,
      { method: 'GET' },
      env
    );
    const { messages } = (await msgsAfterDel.json()) as { messages: AiMessage[] };
    assert.equal(messages.length, 0);
  });

  it('streams SSE for POST /chat with read-only tool round, vision handling, and HITL write proposal', async () => {
    const { db, sqlite } = createInMemoryD1();
    seedFixtureData(sqlite);

    const app = createAiRoutes();
    const env: WorkerBindings = {
      DB: db,
      AI_BASE_URL: 'https://relay.example.com/v1',
      AI_API_KEY: 'sk-chat-test',
      AI_MODEL: 'deepseek-chat',
      AI_VISION_MODEL: 'gemini-2.5-flash',
    };

    const originalFetch = globalThis.fetch;
    let callCount = 0;
    const seenModels: string[] = [];

    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      callCount++;
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
      seenModels.push(parsedBody.model ?? '');

      if (callCount === 1) {
        const round1Sse = [
          'data: {"choices":[{"index":0,"delta":{"reasoning_content":"先查老豆腐食谱详情。"}}]}\n\n',
          'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_read_1","type":"function","function":{"name":"get_recipe_detail","arguments":"{\\"recipeId\\":\\"recipe_tofu\\"}"}}]}}]}\n\n',
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\n',
          'data: [DONE]\n\n',
        ].join('');

        return new Response(round1Sse, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      const round2Sse = [
        'data: {"choices":[{"index":0,"delta":{"content":"已帮你识别小票并整理入库提案。"}}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_write_1","type":"function","function":{"name":"upsert_inventory_items","arguments":"{\\"items\\":[{\\"name\\":\\"盒马嫩豆腐\\",\\"category\\":\\"fresh\\",\\"quantity\\":1,\\"unit\\":\\"盒\\"}],\\"summary\\":\\"小票入库盒马嫩豆腐 1 盒\\"}"}}]}}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\n',
        'data: [DONE]\n\n',
      ].join('');

      return new Response(round2Sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as typeof fetch;

    try {
      const res = await app.request(
        'http://localhost/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: '帮我识别这张盒马小票',
            imageDataUrl: 'data:image/jpeg;base64,VERY_LONG_BASE64_PAYLOAD_NOT_FOR_DB',
            activeView: 'fridge',
          }),
        },
        env
      );

      assert.equal(res.status, 200);
      assert.ok((res.headers.get('content-type') ?? '').includes('text/event-stream'));

      const rawSse = await res.text();
      assert.ok(rawSse.includes('event: session'));
      assert.ok(rawSse.includes('event: thinking'));
      assert.ok(rawSse.includes('event: tool_status'));
      assert.ok(rawSse.includes('event: delta'));
      assert.ok(rawSse.includes('event: proposal'));
      assert.ok(rawSse.includes('event: done'));

      // Vision model auto-selected because imageDataUrl was attached
      assert.deepEqual(seenModels, ['gemini-2.5-flash', 'gemini-2.5-flash']);

      // Base64 image must NOT be stored in D1 ai_messages
      const storedUser = sqlite
        .prepare(`SELECT content, image_url FROM ai_messages WHERE role = 'user' LIMIT 1`)
        .get() as { content: string; image_url: string | null };
      assert.ok(storedUser.content.includes('[已附图片]'));
      assert.ok(!storedUser.content.includes('VERY_LONG_BASE64'));
      assert.equal(storedUser.image_url, '[attached]');

      // Write tool was NOT executed yet — only stored as pending proposal
      const notInsertedYet = sqlite
        .prepare(`SELECT id FROM inventory_items WHERE name = '盒马嫩豆腐'`)
        .get();
      assert.equal(notInsertedYet, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
