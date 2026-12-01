import {
  INITIAL_KITCHEN_ITEMS,
  INITIAL_WEEKLY_PLAN,
  IRON_RULES,
  KITCHEN_PREFERENCES,
  SOLO_RECIPES,
  THREE_SAUCES_GUIDE,
  type KitchenItem,
} from '../../src/data/kitchenPlanner';
import type {
  InventoryCategory,
  InventoryManageMode,
  RecipeIngredient,
  StorageLocation,
} from '../../shared/types';

const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS kitchen_memories (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL CHECK (category IN ('preference', 'taboo', 'sauce_guide', 'iron_rule', 'cooldown')),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    structured_meta_json TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    cooldown_until TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kitchen_memories_category_active ON kitchen_memories (category, is_active, sort_order)`,
  `CREATE TABLE IF NOT EXISTS equipment (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'owned' CHECK (status IN ('owned', 'wishlist', 'idle')),
    spec TEXT NOT NULL DEFAULT '',
    capabilities_json TEXT NOT NULL DEFAULT '[]',
    restrictions_json TEXT NOT NULL DEFAULT '[]',
    usage_tip TEXT NOT NULL DEFAULT '',
    estimated_price REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_equipment_status ON equipment (status, sort_order)`,
  `CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('fresh', 'staple', 'condiment')),
    manage_mode TEXT NOT NULL DEFAULT 'status' CHECK (manage_mode IN ('portion', 'status')),
    quantity REAL,
    unit TEXT,
    stock_status TEXT NOT NULL DEFAULT 'plenty' CHECK (stock_status IN ('plenty', 'low', 'out')),
    storage TEXT NOT NULL DEFAULT 'fridge' CHECK (storage IN ('fridge', 'freezer', 'pantry')),
    in_stock INTEGER NOT NULL DEFAULT 0,
    on_shopping_list INTEGER NOT NULL DEFAULT 0,
    priority TEXT NOT NULL DEFAULT 'tier3_pantry',
    purchased_at TEXT,
    shelf_life_days INTEGER,
    estimated_price REAL NOT NULL DEFAULT 0,
    spec TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_inventory_category_stock ON inventory_items (category, in_stock)`,
  `CREATE INDEX IF NOT EXISTS idx_inventory_shopping ON inventory_items (on_shopping_list, category)`,
  `CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL CHECK (category IN ('qiangguo_noodles', 'steamed_noodles', 'rice_bowl', 'fried_rice', 'tofu_porridge', 'other')),
    is_featured_tonight INTEGER NOT NULL DEFAULT 0,
    is_fresh_rotation INTEGER NOT NULL DEFAULT 0,
    prep_minutes INTEGER NOT NULL DEFAULT 5,
    cook_minutes INTEGER NOT NULL DEFAULT 10,
    calories INTEGER NOT NULL DEFAULT 500,
    protein_grams INTEGER NOT NULL DEFAULT 20,
    image_key TEXT NOT NULL DEFAULT 'stir_fry',
    core_equipment_ids_json TEXT NOT NULL DEFAULT '[]',
    existing_condiment_ids_json TEXT NOT NULL DEFAULT '[]',
    required_addition_ids_json TEXT NOT NULL DEFAULT '[]',
    required_ingredients_json TEXT NOT NULL DEFAULT '[]',
    flavor_formula TEXT NOT NULL DEFAULT '',
    sauce_division_note TEXT NOT NULL DEFAULT '',
    anti_fail_rule TEXT NOT NULL DEFAULT '',
    solo_portion_note TEXT NOT NULL DEFAULT '',
    steps_json TEXT NOT NULL DEFAULT '[]',
    rating REAL,
    cook_count INTEGER NOT NULL DEFAULT 0,
    last_cooked_at TEXT,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_recipes_category_featured ON recipes (category, is_featured_tonight, is_archived)`,
  `CREATE TABLE IF NOT EXISTS meal_plans (
    id TEXT PRIMARY KEY,
    plan_date TEXT NOT NULL,
    meal_type TEXT NOT NULL DEFAULT 'dinner' CHECK (meal_type IN ('dinner', 'lunch', 'breakfast')),
    mode TEXT NOT NULL DEFAULT 'cook' CHECK (mode IN ('cook', 'eat_out', 'skip')),
    recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
    focus_label TEXT NOT NULL DEFAULT '',
    prep_chain_note TEXT NOT NULL DEFAULT '',
    rice_prep_flag TEXT NOT NULL DEFAULT 'noodle_or_porridge' CHECK (rice_prep_flag IN ('cook_two_portions', 'use_chilled_rice', 'noodle_or_porridge')),
    completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (plan_date, meal_type)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_meal_plans_date ON meal_plans (plan_date, meal_type)`,
  `CREATE TABLE IF NOT EXISTS cooking_logs (
    id TEXT PRIMARY KEY,
    recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
    recipe_title TEXT NOT NULL,
    meal_plan_id TEXT REFERENCES meal_plans(id) ON DELETE SET NULL,
    cooked_at TEXT NOT NULL,
    rating TEXT NOT NULL CHECK (rating IN ('great', 'ok', 'fail')),
    notes TEXT NOT NULL DEFAULT '',
    consumed_items_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cooking_logs_cooked_at ON cooking_logs (cooked_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_cooking_logs_recipe ON cooking_logs (recipe_id)`,
  `CREATE TABLE IF NOT EXISTS ai_sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    model TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_sessions_updated ON ai_sessions (updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
    content TEXT NOT NULL DEFAULT '',
    reasoning_content TEXT,
    image_url TEXT,
    model_used TEXT,
    tool_proposals_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_messages_session_created ON ai_messages (session_id, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

function getChinaDateString(offsetDays: number = 0): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  const target = new Date(Date.now() + chinaOffsetMs + offsetDays * 86_400_000);
  return target.toISOString().slice(0, 10);
}

function getEquipmentCapabilities(id: string): string[] {
  switch (id) {
    case 'gas_stove':
      return ['猛火快炒', '滚汤炝锅', '干爽炒饭锅气'];
    case 'wok':
      return ['干煎老豆腐', '炝锅煮面', '架筷清蒸鲜面', '空锅干焙虾皮', '熬黄小米粥'];
    case 'mini_rice_cooker':
      return ['一次焖2人份米饭', '热盖浇饭+次日冷藏炒饭衔接'];
    case 'air_fryer':
      return ['辅助复热干粮'];
    case 'knife':
      return ['半解冻五花肉切片', '蒜米切绿豆粗粒', '刀面压碎虾皮'];
    default:
      return [];
  }
}

function getEquipmentRestrictions(id: string): string[] {
  switch (id) {
    case 'air_fryer':
      return [
        '严禁用空气炸锅解冻生冻肉（会把外层吹灰硬、猪油提前流干）',
        '不推荐用于烤肉/油炸类主菜口感',
      ];
    case 'mini_rice_cooker':
      return ['最后10分钟焖饭糊化阶段严禁提前断电'];
    case 'knife':
      return ['切红小米椒/螺丝椒时左手务必套保鲜袋防辣手'];
    default:
      return [];
  }
}

function getInventoryMetadata(item: KitchenItem): {
  manageMode: InventoryManageMode;
  quantity: number | null;
  unit: string | null;
  storage: StorageLocation;
  shelfLifeDays: number | null;
} {
  switch (item.id) {
    case 'rapeseed_oil':
    case 'basic_seasonings':
    case 'dried_shrimp':
      return {
        manageMode: 'status',
        quantity: null,
        unit: null,
        storage: 'pantry',
        shelfLifeDays: null,
      };
    case 'aromatics_fresh':
      return {
        manageMode: 'status',
        quantity: null,
        unit: null,
        storage: 'fridge',
        shelfLifeDays: 5,
      };
    case 'family_nut_chili':
      return {
        manageMode: 'portion',
        quantity: 2,
        unit: '罐',
        storage: 'fridge',
        shelfLifeDays: 180,
      };
    case 'duojiao_sauce':
    case 'hema_tomato_sauce':
      return {
        manageMode: 'status',
        quantity: null,
        unit: null,
        storage: 'fridge',
        shelfLifeDays: 90,
      };
    case 'buy_pork_belly':
      return {
        manageMode: 'portion',
        quantity: 4,
        unit: '份',
        storage: 'freezer',
        shelfLifeDays: 30,
      };
    case 'buy_fresh_noodles_duo':
      return {
        manageMode: 'portion',
        quantity: 2,
        unit: '袋',
        storage: 'fridge',
        shelfLifeDays: 4,
      };
    case 'buy_provence_tomato_beans':
      return {
        manageMode: 'portion',
        quantity: 2,
        unit: '份',
        storage: 'fridge',
        shelfLifeDays: 5,
      };
    case 'buy_muxu_pack':
      return {
        manageMode: 'portion',
        quantity: 3,
        unit: '份',
        storage: 'fridge',
        shelfLifeDays: 7,
      };
    case 'buy_fresh_rotation_veg':
      return {
        manageMode: 'portion',
        quantity: 2,
        unit: '样',
        storage: 'fridge',
        shelfLifeDays: 4,
      };
    case 'buy_tofu_millet':
      return {
        manageMode: 'portion',
        quantity: 2,
        unit: '份',
        storage: 'fridge',
        shelfLifeDays: 3,
      };
    default:
      return {
        manageMode: item.category === 'condiment' ? 'status' : 'portion',
        quantity: item.category === 'condiment' ? null : 1,
        unit: item.category === 'condiment' ? null : '份',
        storage: item.category === 'condiment' ? 'pantry' : 'fridge',
        shelfLifeDays: item.category === 'fresh' ? 4 : null,
      };
  }
}

let readyPromise: Promise<void> | null = null;

export function resetDatabaseReadyCache(): void {
  readyPromise = null;
}

export async function ensureDatabaseReady(db: D1Database): Promise<void> {
  if (!readyPromise) {
    readyPromise = initializeAndSeedDatabase(db).catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

async function initializeAndSeedDatabase(db: D1Database): Promise<void> {
  // 1. Ensure schema tables & indexes exist (safe idempotent DDL)
  await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));

  // 2. Check if already seeded (idempotent guard)
  const counts = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM recipes) AS recipes_count,
        (SELECT COUNT(*) FROM equipment) AS equipment_count`
    )
    .first<{ recipes_count: number; equipment_count: number }>();

  if ((counts?.recipes_count ?? 0) > 0 || (counts?.equipment_count ?? 0) > 0) {
    return;
  }

  const now = new Date().toISOString();
  const cooldownUntil = getChinaDateString(14);
  const statements: D1PreparedStatement[] = [];

  // 3. Seed 5 owned tools into `equipment`
  const tools = INITIAL_KITCHEN_ITEMS.filter((item) => item.category === 'tool');
  tools.forEach((tool, idx) => {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO equipment (
            id, name, status, spec, capabilities_json, restrictions_json,
            usage_tip, estimated_price, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          tool.id,
          tool.name,
          tool.owned ? 'owned' : 'wishlist',
          tool.spec,
          JSON.stringify(getEquipmentCapabilities(tool.id)),
          JSON.stringify(getEquipmentRestrictions(tool.id)),
          tool.usageTip,
          tool.estimatedPrice,
          idx + 1,
          now,
          now
        )
    );
  });

  // 4. Seed 7 owned condiment/sauce groups + 6 fresh/staple shopping list items into `inventory_items`
  const inventorySource = INITIAL_KITCHEN_ITEMS.filter(
    (item) => item.category !== 'tool'
  );
  const itemLookup = new Map(INITIAL_KITCHEN_ITEMS.map((item) => [item.id, item]));

  for (const item of inventorySource) {
    const meta = getInventoryMetadata(item);
    const inStock = item.owned ? 1 : 0;
    const onShoppingList = item.owned ? 0 : 1;
    const stockStatus = item.owned ? 'plenty' : 'out';
    const note = [item.reason, item.usageTip].filter(Boolean).join('｜');

    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO inventory_items (
            id, name, category, manage_mode, quantity, unit, stock_status,
            storage, in_stock, on_shopping_list, priority, purchased_at,
            shelf_life_days, estimated_price, spec, note, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          item.id,
          item.name,
          item.category as InventoryCategory,
          meta.manageMode,
          item.owned ? meta.quantity : null,
          meta.unit,
          stockStatus,
          meta.storage,
          inStock,
          onShoppingList,
          item.priority,
          item.owned ? getChinaDateString(0) : null,
          meta.shelfLifeDays,
          item.estimatedPrice,
          item.spec,
          note,
          now,
          now
        )
    );
  }

  // 5. Seed all 14 tailored recipes into `recipes`
  for (const recipe of SOLO_RECIPES) {
    const requiredIngredients: RecipeIngredient[] = [
      ...recipe.requiredAdditionIds.map((reqId) => {
        const ref = itemLookup.get(reqId);
        return {
          inventoryItemId: reqId,
          name: ref ? ref.name : reqId,
          amount: ref ? ref.spec : '适量',
          optional: false,
        };
      }),
      ...recipe.existingCondimentIds.map((condId) => {
        const ref = itemLookup.get(condId);
        return {
          inventoryItemId: condId,
          name: ref ? ref.name : condId,
          amount: '按味型公式适量',
          optional: false,
        };
      }),
    ];

    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO recipes (
            id, title, subtitle, category, is_featured_tonight, is_fresh_rotation,
            prep_minutes, cook_minutes, calories, protein_grams, image_key,
            core_equipment_ids_json, existing_condiment_ids_json, required_addition_ids_json,
            required_ingredients_json, flavor_formula, sauce_division_note,
            anti_fail_rule, solo_portion_note, steps_json,
            rating, cook_count, last_cooked_at, is_archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          recipe.id,
          recipe.title,
          recipe.subtitle,
          recipe.category,
          recipe.isFeaturedTonight ? 1 : 0,
          recipe.isFreshRotation ? 1 : 0,
          recipe.prepMinutes,
          recipe.cookMinutes,
          recipe.calories,
          recipe.proteinGrams,
          recipe.imageKey,
          JSON.stringify(recipe.coreEquipmentIds),
          JSON.stringify(recipe.existingCondimentIds),
          JSON.stringify(recipe.requiredAdditionIds),
          JSON.stringify(requiredIngredients),
          recipe.flavorFormula,
          recipe.sauceDivisionNote,
          recipe.antiFailRule,
          recipe.soloPortionNote,
          JSON.stringify(recipe.steps),
          null,
          0,
          null,
          0,
          now,
          now
        )
    );
  }

  // 6. Seed kitchen memories: preferences, taboos, 3 sauce guides, 7 iron rules, 2 cooldowns
  let memoryOrder = 1;

  // Scenario preference
  statements.push(
    db
      .prepare(
        `INSERT OR IGNORE INTO kitchen_memories (
          id, category, title, content, structured_meta_json, is_active,
          cooldown_until, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'pref_scenario',
        'preference',
        '一人食用餐场景',
        KITCHEN_PREFERENCES.scenario,
        JSON.stringify({ kind: 'scenario' }),
        1,
        null,
        memoryOrder++,
        now,
        now
      )
  );

  KITCHEN_PREFERENCES.likes.forEach((like, idx) => {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO kitchen_memories (
            id, category, title, content, structured_meta_json, is_active,
            cooldown_until, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `pref_like_${idx + 1}`,
          'preference',
          `风味偏好 ${idx + 1}`,
          like,
          JSON.stringify({ kind: 'like' }),
          1,
          null,
          memoryOrder++,
          now,
          now
        )
    );
  });

  KITCHEN_PREFERENCES.taboos.forEach((taboo, idx) => {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO kitchen_memories (
            id, category, title, content, structured_meta_json, is_active,
            cooldown_until, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `taboo_${idx + 1}`,
          'taboo',
          `饮食雷区 ${idx + 1}`,
          taboo,
          JSON.stringify({ severity: 'strict' }),
          1,
          null,
          memoryOrder++,
          now,
          now
        )
    );
  });

  THREE_SAUCES_GUIDE.forEach((sauce) => {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO kitchen_memories (
            id, category, title, content, structured_meta_json, is_active,
            cooldown_until, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          sauce.id,
          'sauce_guide',
          sauce.name,
          `${sauce.role}。${sauce.ironRule} 最适合：${sauce.bestFor}（保存：${sauce.storage}）`,
          JSON.stringify({
            storage: sauce.storage,
            role: sauce.role,
            ironRule: sauce.ironRule,
            bestFor: sauce.bestFor,
          }),
          1,
          null,
          memoryOrder++,
          now,
          now
        )
    );
  });

  IRON_RULES.forEach((rule) => {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO kitchen_memories (
            id, category, title, content, structured_meta_json, is_active,
            cooldown_until, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          rule.id,
          'iron_rule',
          `${rule.number} · ${rule.title}`,
          rule.ruleDetail,
          JSON.stringify({
            number: rule.number,
            lessonSource: rule.lessonSource,
          }),
          1,
          null,
          memoryOrder++,
          now,
          now
        )
    );
  });

  const cooldownSeeds = [
    {
      id: 'cooldown_potato_pork',
      title: '普通五花肉烧土豆',
      content: '近期已吃够，本轮优先换新搭配（木须肉、豆角、蒜苗豆腐皮、香芹蒜黄、白萝卜或清爽蒸面）。',
    },
    {
      id: 'cooldown_chili_pork',
      title: '五花肉炒辣椒',
      content: '近期已吃够，暂时进入吃腻冷却期，优先轮换其他时蔬与清蒸鲜细面。',
    },
  ];

  for (const cd of cooldownSeeds) {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO kitchen_memories (
            id, category, title, content, structured_meta_json, is_active,
            cooldown_until, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          cd.id,
          'cooldown',
          cd.title,
          cd.content,
          JSON.stringify({ reason: 'recently_overplayed' }),
          1,
          cooldownUntil,
          memoryOrder++,
          now,
          now
        )
    );
  }

  // 7. Seed 5-day upcoming meal plan starting from today (Asia/Shanghai YYYY-MM-DD)
  INITIAL_WEEKLY_PLAN.forEach((day, idx) => {
    const planDate = getChinaDateString(idx);
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO meal_plans (
            id, plan_date, meal_type, mode, recipe_id, focus_label,
            prep_chain_note, rice_prep_flag, completed, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `plan_${planDate}_dinner`,
          planDate,
          'dinner',
          'cook',
          day.dinnerId,
          day.focusLabel,
          day.prepChainNote,
          day.ricePrepFlag,
          0,
          now,
          now
        )
    );
  });

  await db.batch(statements);
}
