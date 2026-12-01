import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createApp } from '../index';
import { resetDatabaseReadyCache } from '../db/seed';
import type { WorkerBindings } from '../env';

/**
 * Lightweight D1Database adapter backed by Node's built-in `node:sqlite` in-memory DB.
 * Executes the real SQLite queries and schema constraints used in Cloudflare D1.
 */
function createMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const createStatement = (sql: string, params: SQLInputValue[] = []) => {
    const stmtObj = {
      bind(...values: unknown[]) {
        return createStatement(sql, values as SQLInputValue[]);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...params) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) {
          return (row[colName] as T) ?? null;
        }
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...params) as T[];
        return {
          results,
          success: true,
          meta: {
            duration: 0,
            changes: 0,
            last_row_id: 0,
            changed_db: false,
            size_after: 0,
            rows_read: results.length,
            rows_written: 0,
          },
        };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...params);
        return {
          results: [],
          success: true,
          meta: {
            duration: 0,
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
            changed_db: Number(info.changes ?? 0) > 0,
            size_after: 0,
            rows_read: 0,
            rows_written: Number(info.changes ?? 0),
          },
        };
      },
    };
    return stmtObj;
  };

  return {
    prepare(sql: string) {
      return createStatement(sql) as unknown as D1PreparedStatement;
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]) {
      const outputs: D1Result<T>[] = [];
      for (const stmt of statements) {
        const res = await stmt.run();
        outputs.push(res as unknown as D1Result<T>);
      }
      return outputs;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  } as unknown as D1Database;
}

function createTestContext() {
  resetDatabaseReadyCache();
  const db = createMemoryD1();
  const env: WorkerBindings = {
    DB: db,
    APP_PASSWORD: 'test-password',
    JWT_SECRET: 'test-jwt-secret-key',
    AI_BASE_URL: 'https://relay.example.com/v1',
    AI_API_KEY: 'sk-env-secret-1234567890',
    AI_MODEL: 'deepseek-chat',
    AI_VISION_MODEL: 'gemini-2.5-flash',
    AI_MODEL_PRESETS: 'deepseek-chat,gemini-2.5-flash,gpt-4o-mini',
  };
  const app = createApp();

  let cookieHeader = '';

  const request = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookieHeader && !headers.has('cookie')) {
      headers.set('cookie', cookieHeader);
    }
    const res = await app.request(
      `http://localhost${path}`,
      { ...init, headers },
      env
    );
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      cookieHeader = setCookie.split(';')[0];
    }
    return res;
  };

  const login = async () => {
    const res = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' }),
    });
    assert.equal(res.status, 200);
  };

  return { app, env, request, login };
}

test('bootstrap and export endpoints return seeded personal kitchen data and never leak raw AI key', async () => {
  const { request, login } = createTestContext();

  const unauthRes = await request('/api/bootstrap');
  assert.equal(unauthRes.status, 401);

  await login();

  const bootRes = await request('/api/bootstrap');
  assert.equal(bootRes.status, 200);
  const boot = (await bootRes.json()) as {
    memories: unknown[];
    equipment: unknown[];
    inventory: unknown[];
    recipes: unknown[];
    mealPlans: unknown[];
    cookingLogs: unknown[];
    aiSettings: {
      hasApiKey: boolean;
      maskedApiKey: string;
      source: string;
      apiKey?: string;
    };
  };

  assert.equal(boot.equipment.length, 5);
  assert.equal(boot.inventory.length, 13);
  assert.equal(boot.recipes.length, 14);
  assert.equal(boot.memories.length, 25);
  assert.equal(boot.mealPlans.length, 5);
  assert.equal(boot.aiSettings.hasApiKey, true);
  assert.equal(boot.aiSettings.maskedApiKey, 'sk-e...7890');
  assert.equal(boot.aiSettings.apiKey, undefined);

  const jsonExportRes = await request('/api/export/json');
  assert.equal(jsonExportRes.status, 200);
  assert.match(
    jsonExportRes.headers.get('content-disposition') ?? '',
    /eat-kitchen-backup\.json/
  );
  const jsonBackup = await jsonExportRes.text();
  assert.equal(jsonBackup.includes('sk-env-secret-1234567890'), false);

  const mdExportRes = await request('/api/export/markdown');
  assert.equal(mdExportRes.status, 200);
  assert.match(mdExportRes.headers.get('content-type') ?? '', /text\/markdown/);
  const md = await mdExportRes.text();
  assert.ok(md.includes('一味独食'));
  assert.ok(md.includes('家传干果香酥辣椒酱'));
  assert.ok(md.includes('河南无糖茄汁云朵蛋花炝锅鲜韭叶面'));
});

test('CRUD lifecycle for memories, equipment, inventory (including batch-purchase), recipes, and meal plans', async () => {
  const { request, login } = createTestContext();
  await login();

  // Memories CRUD
  const createMem = await request('/api/memories', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      category: 'iron_rule',
      title: '测试铁律',
      content: '热锅冷油不粘底',
    }),
  });
  assert.equal(createMem.status, 201);
  const { memory } = (await createMem.json()) as { memory: { id: string; title: string } };
  assert.equal(memory.title, '测试铁律');

  const patchMem = await request(`/api/memories/${memory.id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ isActive: false, title: '测试铁律-已更新' }),
  });
  assert.equal(patchMem.status, 200);
  const patchedMem = (await patchMem.json()) as { memory: { isActive: boolean; title: string } };
  assert.equal(patchedMem.memory.isActive, false);
  assert.equal(patchedMem.memory.title, '测试铁律-已更新');

  const delMem = await request(`/api/memories/${memory.id}`, { method: 'DELETE' });
  assert.equal(delMem.status, 200);

  // Equipment CRUD
  const createEq = await request('/api/equipment', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: '不粘奶锅',
      status: 'wishlist',
      spec: '16cm 煮面煮粥',
      estimatedPrice: 69,
    }),
  });
  assert.equal(createEq.status, 201);
  const { item: eqItem } = (await createEq.json()) as { item: { id: string; status: string } };
  assert.equal(eqItem.status, 'wishlist');

  const patchEq = await request(`/api/equipment/${eqItem.id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'owned' }),
  });
  assert.equal(patchEq.status, 200);
  assert.equal(((await patchEq.json()) as { item: { status: string } }).item.status, 'owned');

  // Inventory CRUD + batch-purchase
  const createInv = await request('/api/inventory', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: '新鲜蒜黄',
      category: 'fresh',
      manageMode: 'portion',
      quantity: 0,
      unit: '份',
      inStock: false,
      onShoppingList: true,
      estimatedPrice: 8,
    }),
  });
  assert.equal(createInv.status, 201);
  const { item: invItem } = (await createInv.json()) as { item: { id: string } };

  const batchRes = await request('/api/inventory/batch-purchase', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: [invItem.id, 'buy_pork_belly'] }),
  });
  assert.equal(batchRes.status, 200);
  const batchData = (await batchRes.json()) as {
    items: Array<{
      id: string;
      inStock: boolean;
      onShoppingList: boolean;
      quantity: number | null;
      purchasedAt: string | null;
    }>;
  };
  assert.equal(batchData.items.length, 2);
  for (const bought of batchData.items) {
    assert.equal(bought.inStock, true);
    assert.equal(bought.onShoppingList, false);
    assert.equal(bought.quantity, 1);
    assert.match(bought.purchasedAt ?? '', /^\d{4}-\d{2}-\d{2}$/);
  }

  // Recipes CRUD
  const createRec = await request('/api/recipes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      title: '蒜黄滑蛋炒五花肉',
      subtitle: '10分钟快手下饭菜',
      category: 'rice_bowl',
      flavorFormula: '生抽1勺 + 白胡椒粉',
      steps: [
        {
          phase: 'wok',
          deviceLabel: '炒锅',
          title: '大火快炒',
          detail: '五花肉煸香后下蒜黄炒20秒',
          durationSeconds: 120,
        },
      ],
    }),
  });
  assert.equal(createRec.status, 201);
  const { recipe } = (await createRec.json()) as { recipe: { id: string; steps: Array<{ id: string }> } };
  assert.ok(recipe.steps[0].id);

  const getRec = await request(`/api/recipes/${recipe.id}`);
  assert.equal(getRec.status, 200);

  // Meal Plans upsert on unique (plan_date, meal_type)
  const putPlan1 = await request('/api/meal-plans', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      plans: [
        {
          planDate: '2026-12-20',
          mealType: 'dinner',
          mode: 'cook',
          recipeId: recipe.id,
          focusLabel: '新菜试做',
        },
      ],
    }),
  });
  assert.equal(putPlan1.status, 200);

  const putPlan2 = await request('/api/meal-plans', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      plans: [
        {
          planDate: '2026-12-20',
          mealType: 'dinner',
          mode: 'eat_out',
          focusLabel: '朋友聚餐',
        },
      ],
    }),
  });
  assert.equal(putPlan2.status, 200);
  const updatedPlans = (await putPlan2.json()) as {
    mealPlans: Array<{ mode: string; recipeId: string | null; focusLabel: string }>;
  };
  assert.equal(updatedPlans.mealPlans[0].mode, 'eat_out');
  assert.equal(updatedPlans.mealPlans[0].recipeId, null);
  assert.equal(updatedPlans.mealPlans[0].focusLabel, '朋友聚餐');
});

test('POST /api/cooking-logs deducts inventory, updates recipe stats, completes meal plan, and adds retrospective memories', async () => {
  const { request, login } = createTestContext();
  await login();

  // First put pork belly in stock with quantity = 2
  const stockPork = await request('/api/inventory/buy_pork_belly', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      inStock: true,
      onShoppingList: false,
      quantity: 2,
      stockStatus: 'plenty',
    }),
  });
  assert.equal(stockPork.status, 200);

  // Put tofu_millet in stock with quantity = 1 so deducting 1 marks it out of stock
  const stockTofu = await request('/api/inventory/buy_tofu_millet', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      inStock: true,
      onShoppingList: false,
      quantity: 1,
      stockStatus: 'plenty',
    }),
  });
  assert.equal(stockTofu.status, 200);

  // Schedule a meal plan for 2026-12-25
  const planRes = await request('/api/meal-plans', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      plans: [
        {
          planDate: '2026-12-25',
          mealType: 'dinner',
          mode: 'cook',
          recipeId: 'dish_wuhua_onion_panfried_tofu',
          focusLabel: '圣诞治愈虎皮煎老豆腐',
        },
      ],
    }),
  });
  const planData = (await planRes.json()) as { mealPlans: Array<{ id: string }> };
  const mealPlanId = planData.mealPlans[0].id;

  // Check in cooking log
  const logRes = await request('/api/cooking-logs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      recipeId: 'dish_wuhua_onion_panfried_tofu',
      cookedDate: '2026-12-25',
      mealPlanId,
      rating: 'great',
      notes: '焦壳超脆，小米粥米油很浓！',
      deductions: [
        { itemId: 'buy_pork_belly', deltaQuantity: 1 },
        { itemId: 'buy_tofu_millet', deltaQuantity: 1 },
        { itemId: 'duojiao_sauce', newStockStatus: 'low' },
      ],
      addIronRule: {
        title: '老豆腐切片厚度铁律',
        content: '切1cm厚片最不容易碎且外脆里嫩',
      },
      addCooldown: {
        title: '煎老豆腐',
        days: 7,
      },
    }),
  });

  assert.equal(logRes.status, 201);
  const { log } = (await logRes.json()) as {
    log: { id: string; recipeId: string; rating: string; consumedItems: unknown[] };
  };
  assert.equal(log.recipeId, 'dish_wuhua_onion_panfried_tofu');
  assert.equal(log.rating, 'great');
  assert.equal(log.consumedItems.length, 3);

  // Verify recipe stats incremented
  const recRes = await request('/api/recipes/dish_wuhua_onion_panfried_tofu');
  const { recipe } = (await recRes.json()) as {
    recipe: { cookCount: number; rating: number; lastCookedAt: string };
  };
  assert.equal(recipe.cookCount, 1);
  assert.equal(recipe.rating, 5);
  assert.equal(recipe.lastCookedAt, '2026-12-25');

  // Verify meal plan marked completed
  const plansCheck = await request('/api/meal-plans?from=2026-12-25&to=2026-12-25');
  const plansJson = (await plansCheck.json()) as {
    mealPlans: Array<{ id: string; completed: boolean }>;
  };
  assert.equal(plansJson.mealPlans[0].completed, true);

  // Verify inventory deductions
  const invRes = await request('/api/inventory');
  const { items } = (await invRes.json()) as {
    items: Array<{
      id: string;
      quantity: number | null;
      inStock: boolean;
      stockStatus: string;
    }>;
  };
  const pork = items.find((i) => i.id === 'buy_pork_belly');
  const tofu = items.find((i) => i.id === 'buy_tofu_millet');
  const duojiao = items.find((i) => i.id === 'duojiao_sauce');
  assert.equal(pork?.quantity, 1);
  assert.equal(pork?.inStock, true);
  assert.equal(tofu?.quantity, 0);
  assert.equal(tofu?.inStock, false);
  assert.equal(tofu?.stockStatus, 'out');
  assert.equal(duojiao?.stockStatus, 'low');

  // Verify memories added
  const memRes = await request('/api/memories');
  const { memories } = (await memRes.json()) as {
    memories: Array<{ category: string; title: string; cooldownUntil: string | null }>;
  };
  assert.ok(
    memories.some(
      (m) => m.category === 'iron_rule' && m.title === '老豆腐切片厚度铁律'
    )
  );
  assert.ok(
    memories.some(
      (m) =>
        m.category === 'cooldown' &&
        m.title === '煎老豆腐' &&
        m.cooldownUntil === '2027-01-01'
    )
  );
});

test('AI relay settings preserve existing API key when omitted/empty and mask output', async () => {
  const { request, login } = createTestContext();
  await login();

  const put1 = await request('/api/settings/ai', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      baseUrl: 'https://my-relay.example.com/v1',
      apiKey: 'sk-custom-relay-key-9999',
      defaultModel: 'deepseek-chat',
      visionModel: 'gemini-2.5-flash',
      modelPresets: ['deepseek-chat', 'gemini-2.5-flash'],
    }),
  });
  assert.equal(put1.status, 200);
  const s1 = (await put1.json()) as {
    baseUrl: string;
    hasApiKey: boolean;
    maskedApiKey: string;
    source: string;
    apiKey?: string;
  };
  assert.equal(s1.source, 'db');
  assert.equal(s1.hasApiKey, true);
  assert.equal(s1.maskedApiKey, 'sk-c...9999');
  assert.equal(s1.apiKey, undefined);

  // Updating model without sending apiKey (or sending empty string) preserves stored key
  const put2 = await request('/api/settings/ai', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      apiKey: '',
      defaultModel: 'gemini-2.5-flash',
    }),
  });
  assert.equal(put2.status, 200);
  const s2 = (await put2.json()) as {
    defaultModel: string;
    maskedApiKey: string;
  };
  assert.equal(s2.defaultModel, 'gemini-2.5-flash');
  assert.equal(s2.maskedApiKey, 'sk-c...9999');

  // Test connection endpoint with mocked global fetch
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        id: 'chatcmpl-test',
        model: 'gemini-2.5-flash',
        choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    const testRes = await request('/api/settings/ai/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(testRes.status, 200);
    const testData = (await testRes.json()) as { ok: boolean; model: string };
    assert.equal(testData.ok, true);
    assert.equal(testData.model, 'gemini-2.5-flash');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
