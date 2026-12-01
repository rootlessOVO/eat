import type {
  CookingStep,
  CookingStepPhase,
  EquipmentStatus,
  InventoryCategory,
  InventoryManageMode,
  MealCategory,
  MealPlanMode,
  MealType,
  MemoryCategory,
  RecipeImageKey,
  RecipeIngredient,
  RicePrepFlag,
  StockStatus,
  StorageLocation,
  ToolProposalItem,
} from '../../shared/types';
import { getEnvAiDefaults, type WorkerBindings } from '../env';

export interface AiRuntimeConfig {
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  visionModel: string;
  modelPresets: string[];
}

export interface WriteExecutionResult {
  ok: boolean;
  resultMessage: string;
}

const VALID_INVENTORY_CATEGORIES = new Set<InventoryCategory>(['fresh', 'staple', 'condiment']);
const VALID_MANAGE_MODES = new Set<InventoryManageMode>(['portion', 'status']);
const VALID_STOCK_STATUSES = new Set<StockStatus>(['plenty', 'low', 'out']);
const VALID_STORAGE_LOCATIONS = new Set<StorageLocation>(['fridge', 'freezer', 'pantry']);
const VALID_MEAL_CATEGORIES = new Set<MealCategory>([
  'qiangguo_noodles',
  'steamed_noodles',
  'rice_bowl',
  'fried_rice',
  'tofu_porridge',
  'other',
]);
const VALID_IMAGE_KEYS = new Set<RecipeImageKey>([
  'noodles',
  'stir_fry',
  'tofu_porridge',
  'kitchen',
]);
const VALID_STEP_PHASES = new Set<CookingStepPhase>([
  'prep',
  'wok',
  'rice_cooker',
  'steam',
  'plate',
]);
const VALID_MEAL_TYPES = new Set<MealType>(['dinner', 'lunch', 'breakfast']);
const VALID_MEAL_MODES = new Set<MealPlanMode>(['cook', 'eat_out', 'skip']);
const VALID_RICE_FLAGS = new Set<RicePrepFlag>([
  'cook_two_portions',
  'use_chilled_rice',
  'noodle_or_porridge',
]);
const VALID_MEMORY_CATEGORIES = new Set<MemoryCategory>([
  'preference',
  'taboo',
  'sauce_guide',
  'iron_rule',
  'cooldown',
]);
const VALID_EQUIPMENT_STATUSES = new Set<EquipmentStatus>(['owned', 'wishlist', 'idle']);

const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  owned: '已拥有',
  wishlist: '待购清单',
  idle: '闲置',
};

function nowIso(): string {
  return new Date().toISOString();
}

function getChinaDateString(offsetDays: number = 0): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  const target = new Date(Date.now() + chinaOffsetMs + offsetDays * 86_400_000);
  return target.toISOString().slice(0, 10);
}

function generateId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${raw}`;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function asNonEmptyString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asOptionalNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function asOptionalBoolean(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  return undefined;
}

function normalizeStringList(val: unknown): string[] | undefined {
  if (val === undefined || val === null) return undefined;
  if (Array.isArray(val)) {
    return val.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    return trimmed
      .split(/[；;,\n、]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return undefined;
}

function inferImageKey(category: MealCategory): RecipeImageKey {
  if (category === 'qiangguo_noodles' || category === 'steamed_noodles') return 'noodles';
  if (category === 'tofu_porridge') return 'tofu_porridge';
  return 'stir_fry';
}

function inferRicePrepFlag(category?: MealCategory): RicePrepFlag {
  if (category === 'rice_bowl') return 'cook_two_portions';
  if (category === 'fried_rice') return 'use_chilled_rice';
  return 'noodle_or_porridge';
}

function normalizeIngredients(raw: unknown): RecipeIngredient[] {
  if (!Array.isArray(raw)) return [];
  const list: RecipeIngredient[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = asNonEmptyString(obj.name);
    if (!name) continue;
    list.push({
      ...(asNonEmptyString(obj.inventoryItemId)
        ? { inventoryItemId: asNonEmptyString(obj.inventoryItemId) }
        : {}),
      name,
      amount: asNonEmptyString(obj.amount) ?? '适量',
      optional: obj.optional === true,
    });
  }
  return list;
}

function normalizeSteps(raw: unknown, recipeId: string): CookingStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: CookingStep[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const title = asNonEmptyString(obj.title);
    const detail = asNonEmptyString(obj.detail);
    if (!title && !detail) return;

    const phaseRaw = asNonEmptyString(obj.phase) as CookingStepPhase | undefined;
    const phase: CookingStepPhase =
      phaseRaw && VALID_STEP_PHASES.has(phaseRaw) ? phaseRaw : 'wok';
    const duration = Math.max(0, Math.round(asOptionalNumber(obj.durationSeconds) ?? 60));
    const parallelTip = asNonEmptyString(obj.parallelTip);

    steps.push({
      id: asNonEmptyString(obj.id) ?? `${recipeId}_step_${index + 1}`,
      phase,
      deviceLabel: asNonEmptyString(obj.deviceLabel) ?? '铁锅',
      title: title ?? `步骤 ${index + 1}`,
      detail: detail ?? title ?? '',
      durationSeconds: duration,
      ...(parallelTip ? { parallelTip } : {}),
    });
  });
  return steps;
}

/**
 * Resolves effective AI relay runtime settings from D1 `app_settings` (`ai_relay_settings`),
 * falling back per-field to environment defaults (`getEnvAiDefaults`).
 */
export async function resolveAiRuntimeConfig(
  db: D1Database,
  env: WorkerBindings
): Promise<AiRuntimeConfig> {
  const defaults = getEnvAiDefaults(env);

  try {
    const row = await db
      .prepare(`SELECT value_json FROM app_settings WHERE key = ?`)
      .bind('ai_relay_settings')
      .first<{ value_json: string }>();

    if (!row?.value_json) {
      return defaults;
    }

    const stored = safeJsonParse<Record<string, unknown>>(row.value_json, {});
    const baseUrl = (asNonEmptyString(stored.baseUrl) ?? defaults.baseUrl).replace(/\/+$/, '');
    const apiKey = asNonEmptyString(stored.apiKey) ?? defaults.apiKey;
    const defaultModel = asNonEmptyString(stored.defaultModel) ?? defaults.defaultModel;
    const visionModel = asNonEmptyString(stored.visionModel) ?? defaults.visionModel;

    const storedPresets = Array.isArray(stored.modelPresets)
      ? stored.modelPresets.map((v) => String(v).trim()).filter(Boolean)
      : [];
    const modelPresets =
      storedPresets.length > 0 ? Array.from(new Set(storedPresets)) : defaults.modelPresets;

    return {
      baseUrl,
      apiKey,
      defaultModel,
      visionModel,
      modelPresets,
    };
  } catch {
    return defaults;
  }
}

interface RecipeRow {
  id: string;
  title: string;
  subtitle: string;
  category: MealCategory;
  prep_minutes: number;
  cook_minutes: number;
  calories: number;
  protein_grams: number;
  image_key: RecipeImageKey;
  core_equipment_ids_json: string;
  existing_condiment_ids_json: string;
  required_addition_ids_json: string;
  required_ingredients_json: string;
  flavor_formula: string;
  sauce_division_note: string;
  anti_fail_rule: string;
  solo_portion_note: string;
  steps_json: string;
  rating: number | null;
  cook_count: number;
  last_cooked_at: string | null;
}

interface SimpleInventoryRow {
  id: string;
  name: string;
  in_stock: number;
  stock_status: StockStatus;
  quantity: number | null;
  unit: string | null;
}

function isIngredientAvailable(
  ing: RecipeIngredient,
  inStockIds: Set<string>,
  inStockNamesLower: string[]
): boolean {
  if (ing.optional) return true;
  if (ing.inventoryItemId && inStockIds.has(ing.inventoryItemId)) {
    return true;
  }
  const needle = ing.name.trim().toLowerCase();
  if (!needle) return true;
  return inStockNamesLower.some((stockName) => stockName.includes(needle) || needle.includes(stockName));
}

/**
 * Executes read-only AI tools (`get_recipe_detail`, `search_recipes`) directly against D1.
 */
export async function executeReadOnlyTool(
  db: D1Database,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  if (toolName === 'get_recipe_detail') {
    const recipeId = asNonEmptyString(args.recipeId);
    if (!recipeId) {
      return { found: false, error: '缺少 recipeId 参数' };
    }

    let recipe = await db
      .prepare(`SELECT * FROM recipes WHERE id = ?`)
      .bind(recipeId)
      .first<RecipeRow>();

    if (!recipe) {
      recipe = await db
        .prepare(`SELECT * FROM recipes WHERE LOWER(title) LIKE LOWER(?) LIMIT 1`)
        .bind(`%${recipeId}%`)
        .first<RecipeRow>();
    }

    if (!recipe) {
      return { found: false, error: `未找到食谱「${recipeId}」` };
    }

    const [invRes, eqRes] = await Promise.all([
      db
        .prepare(`SELECT id, name, in_stock, stock_status, quantity, unit FROM inventory_items WHERE in_stock = 1`)
        .all<SimpleInventoryRow>(),
      db.prepare(`SELECT id, name, status FROM equipment`).all<{ id: string; name: string; status: string }>(),
    ]);

    const inStockItems = invRes.results ?? [];
    const inStockIds = new Set(inStockItems.map((i) => i.id));
    const inStockNamesLower = inStockItems.map((i) => i.name.toLowerCase());
    const eqMap = new Map((eqRes.results ?? []).map((e) => [e.id, e.name]));

    const requiredIngredients = safeJsonParse<RecipeIngredient[]>(
      recipe.required_ingredients_json,
      []
    );
    const coreEquipmentIds = safeJsonParse<string[]>(recipe.core_equipment_ids_json, []);
    const steps = safeJsonParse<CookingStep[]>(recipe.steps_json, []);

    const missingIngredients = requiredIngredients
      .filter((ing) => !isIngredientAvailable(ing, inStockIds, inStockNamesLower))
      .map((ing) => ing.name);

    return {
      found: true,
      recipe: {
        id: recipe.id,
        title: recipe.title,
        subtitle: recipe.subtitle,
        category: recipe.category,
        prepMinutes: recipe.prep_minutes,
        cookMinutes: recipe.cook_minutes,
        totalMinutes: recipe.prep_minutes + recipe.cook_minutes,
        calories: recipe.calories,
        proteinGrams: recipe.protein_grams,
        flavorFormula: recipe.flavor_formula,
        sauceDivisionNote: recipe.sauce_division_note,
        antiFailRule: recipe.anti_fail_rule,
        soloPortionNote: recipe.solo_portion_note,
        equipmentNames: coreEquipmentIds.map((id) => eqMap.get(id) ?? id),
        requiredIngredients,
        missingIngredients,
        readyToCook: missingIngredients.length === 0,
        steps,
        rating: recipe.rating,
        cookCount: recipe.cook_count,
        lastCookedAt: recipe.last_cooked_at,
      },
    };
  }

  if (toolName === 'search_recipes') {
    const query = asNonEmptyString(args.query)?.toLowerCase();
    const categoryRaw = asNonEmptyString(args.category) as MealCategory | undefined;
    const category =
      categoryRaw && VALID_MEAL_CATEGORIES.has(categoryRaw) ? categoryRaw : undefined;
    const onlyReady = args.onlyReady === true;
    const maxMinutes = asOptionalNumber(args.maxMinutes);

    const [recipesRes, invRes] = await Promise.all([
      db
        .prepare(
          `SELECT * FROM recipes WHERE is_archived = 0 ORDER BY is_featured_tonight DESC, cook_count DESC, title ASC`
        )
        .all<RecipeRow>(),
      db
        .prepare(`SELECT id, name, in_stock, stock_status, quantity, unit FROM inventory_items WHERE in_stock = 1`)
        .all<SimpleInventoryRow>(),
    ]);

    const inStockItems = invRes.results ?? [];
    const inStockIds = new Set(inStockItems.map((i) => i.id));
    const inStockNamesLower = inStockItems.map((i) => i.name.toLowerCase());

    const matches = (recipesRes.results ?? [])
      .map((r) => {
        const totalMinutes = r.prep_minutes + r.cook_minutes;
        const requiredIngredients = safeJsonParse<RecipeIngredient[]>(
          r.required_ingredients_json,
          []
        );
        const missingIngredients = requiredIngredients
          .filter((ing) => !isIngredientAvailable(ing, inStockIds, inStockNamesLower))
          .map((ing) => ing.name);

        return {
          row: r,
          totalMinutes,
          readyToCook: missingIngredients.length === 0,
          missingIngredients,
        };
      })
      .filter(({ row, totalMinutes, readyToCook }) => {
        if (category && row.category !== category) return false;
        if (maxMinutes !== undefined && totalMinutes > maxMinutes) return false;
        if (onlyReady && !readyToCook) return false;
        if (query) {
          const haystack = [
            row.title,
            row.subtitle,
            row.flavor_formula,
            row.sauce_division_note,
            row.required_ingredients_json,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      });

    return {
      total: matches.length,
      recipes: matches.slice(0, 15).map(({ row, totalMinutes, readyToCook, missingIngredients }) => ({
        id: row.id,
        title: row.title,
        subtitle: row.subtitle,
        category: row.category,
        totalMinutes,
        readyToCook,
        missingIngredients,
        flavorFormula: row.flavor_formula,
        rating: row.rating,
        lastCookedAt: row.last_cooked_at,
      })),
    };
  }

  return { error: `未知的只读工具：${toolName}` };
}

async function resolveEquipmentIdsByNames(
  db: D1Database,
  names: string[] | undefined
): Promise<string[]> {
  if (!names || names.length === 0) return [];
  const res = await db.prepare(`SELECT id, name FROM equipment`).all<{ id: string; name: string }>();
  const allEq = res.results ?? [];
  const matchedIds: string[] = [];

  for (const name of names) {
    const needle = name.trim().toLowerCase();
    if (!needle) continue;
    const hit = allEq.find(
      (eq) =>
        eq.id.toLowerCase() === needle ||
        eq.name.toLowerCase() === needle ||
        eq.name.toLowerCase().includes(needle) ||
        needle.includes(eq.name.toLowerCase())
    );
    if (hit && !matchedIds.includes(hit.id)) {
      matchedIds.push(hit.id);
    }
  }
  return matchedIds;
}

async function execUpsertInventoryItems(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const rawItems = args.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { ok: false, resultMessage: '缺少有效的食材条目列表（items）。' };
  }

  const now = nowIso();
  const todayChina = getChinaDateString(0);
  let inserted = 0;
  let updated = 0;
  const touchedNames: string[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const name = asNonEmptyString(item.name);
    if (!name) continue;

    const categoryRaw = asNonEmptyString(item.category) as InventoryCategory | undefined;
    const category: InventoryCategory =
      categoryRaw && VALID_INVENTORY_CATEGORIES.has(categoryRaw) ? categoryRaw : 'fresh';

    const requestedId = asNonEmptyString(item.id);
    let existing: {
      id: string;
      name: string;
      category: InventoryCategory;
      manage_mode: InventoryManageMode;
      quantity: number | null;
      unit: string | null;
      stock_status: StockStatus;
      storage: StorageLocation;
      in_stock: number;
      on_shopping_list: number;
      priority: string;
      purchased_at: string | null;
      shelf_life_days: number | null;
      estimated_price: number;
      spec: string;
      note: string;
    } | null = null;

    if (requestedId) {
      existing = await db
        .prepare(`SELECT * FROM inventory_items WHERE id = ?`)
        .bind(requestedId)
        .first();
    }
    if (!existing) {
      existing = await db
        .prepare(`SELECT * FROM inventory_items WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1`)
        .bind(name)
        .first();
    }

    const manageModeRaw = asNonEmptyString(item.manageMode) as InventoryManageMode | undefined;
    const stockStatusRaw = asNonEmptyString(item.stockStatus) as StockStatus | undefined;
    const storageRaw = asNonEmptyString(item.storage) as StorageLocation | undefined;
    const quantity = asOptionalNumber(item.quantity);
    const unit = asNonEmptyString(item.unit);
    const inStockInput = asOptionalBoolean(item.inStock);
    const onShoppingInput = asOptionalBoolean(item.onShoppingList);
    const shelfLifeDays = asOptionalNumber(item.shelfLifeDays);
    const estimatedPrice = asOptionalNumber(item.estimatedPrice);
    const spec = asNonEmptyString(item.spec);
    const note = asNonEmptyString(item.note);

    if (existing) {
      const nextCategory = categoryRaw && VALID_INVENTORY_CATEGORIES.has(categoryRaw) ? categoryRaw : existing.category;
      const nextManageMode =
        manageModeRaw && VALID_MANAGE_MODES.has(manageModeRaw) ? manageModeRaw : existing.manage_mode;
      const nextQuantity = quantity !== undefined ? quantity : existing.quantity;
      const nextUnit = unit !== undefined ? unit : existing.unit;
      const nextStorage =
        storageRaw && VALID_STORAGE_LOCATIONS.has(storageRaw) ? storageRaw : existing.storage;

      let nextInStock = inStockInput !== undefined ? (inStockInput ? 1 : 0) : existing.in_stock;
      let nextStockStatus =
        stockStatusRaw && VALID_STOCK_STATUSES.has(stockStatusRaw)
          ? stockStatusRaw
          : existing.stock_status;

      if (quantity !== undefined && quantity <= 0 && stockStatusRaw === undefined) {
        nextStockStatus = 'out';
        if (inStockInput === undefined) nextInStock = 0;
      } else if (inStockInput === true && stockStatusRaw === undefined && existing.stock_status === 'out') {
        nextStockStatus = 'plenty';
      } else if (stockStatusRaw === 'out' && inStockInput === undefined) {
        nextInStock = 0;
      }

      const nextOnShopping =
        onShoppingInput !== undefined ? (onShoppingInput ? 1 : 0) : existing.on_shopping_list;
      const nextPurchasedAt =
        nextInStock === 1 && (existing.in_stock === 0 || !existing.purchased_at)
          ? todayChina
          : existing.purchased_at;
      const nextShelfLife =
        shelfLifeDays !== undefined ? Math.max(1, Math.round(shelfLifeDays)) : existing.shelf_life_days;
      const nextPrice = estimatedPrice !== undefined ? Math.max(0, estimatedPrice) : existing.estimated_price;
      const nextSpec = spec !== undefined ? spec : existing.spec;
      const nextNote = note !== undefined ? note : existing.note;

      await db
        .prepare(
          `UPDATE inventory_items
           SET name = ?, category = ?, manage_mode = ?, quantity = ?, unit = ?,
               stock_status = ?, storage = ?, in_stock = ?, on_shopping_list = ?,
               purchased_at = ?, shelf_life_days = ?, estimated_price = ?, spec = ?, note = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .bind(
          name,
          nextCategory,
          nextManageMode,
          nextQuantity,
          nextUnit,
          nextStockStatus,
          nextStorage,
          nextInStock,
          nextOnShopping,
          nextPurchasedAt,
          nextShelfLife,
          nextPrice,
          nextSpec,
          nextNote,
          now,
          existing.id
        )
        .run();

      updated++;
      touchedNames.push(name);
    } else {
      const id = requestedId ?? generateId('inv');
      const manageMode: InventoryManageMode =
        manageModeRaw && VALID_MANAGE_MODES.has(manageModeRaw)
          ? manageModeRaw
          : category === 'condiment'
            ? 'status'
            : 'portion';
      const storage: StorageLocation =
        storageRaw && VALID_STORAGE_LOCATIONS.has(storageRaw)
          ? storageRaw
          : category === 'condiment'
            ? 'pantry'
            : 'fridge';
      const onShoppingList = onShoppingInput === true ? 1 : 0;
      const inStock =
        inStockInput !== undefined
          ? inStockInput
            ? 1
            : 0
          : onShoppingList === 1
            ? 0
            : 1;
      const stockStatus: StockStatus =
        stockStatusRaw && VALID_STOCK_STATUSES.has(stockStatusRaw)
          ? stockStatusRaw
          : inStock === 1
            ? 'plenty'
            : 'out';
      const finalQuantity =
        quantity !== undefined
          ? quantity
          : manageMode === 'portion' && inStock === 1
            ? 1
            : null;
      const finalUnit = unit ?? (manageMode === 'portion' ? '份' : null);
      const finalShelfLife =
        shelfLifeDays !== undefined
          ? Math.max(1, Math.round(shelfLifeDays))
          : category === 'fresh'
            ? 4
            : null;
      const purchasedAt = inStock === 1 ? todayChina : null;

      await db
        .prepare(
          `INSERT INTO inventory_items (
            id, name, category, manage_mode, quantity, unit, stock_status,
            storage, in_stock, on_shopping_list, priority, purchased_at,
            shelf_life_days, estimated_price, spec, note, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          name,
          category,
          manageMode,
          finalQuantity,
          finalUnit,
          stockStatus,
          storage,
          inStock,
          onShoppingList,
          inStock === 1 ? 'owned' : 'tier1_must',
          purchasedAt,
          finalShelfLife,
          estimatedPrice !== undefined ? Math.max(0, estimatedPrice) : 0,
          spec ?? '',
          note ?? '',
          now,
          now
        )
        .run();

      inserted++;
      touchedNames.push(name);
    }
  }

  if (inserted === 0 && updated === 0) {
    return { ok: false, resultMessage: '未检测到可写入的有效食材条目。' };
  }

  const parts: string[] = [];
  if (inserted > 0) parts.push(`新增 ${inserted} 项`);
  if (updated > 0) parts.push(`更新 ${updated} 项`);
  return {
    ok: true,
    resultMessage: `已更新库存：${parts.join('，')}（${touchedNames.slice(0, 6).join('、')}${touchedNames.length > 6 ? ' 等' : ''}）。`,
  };
}

async function execDeleteInventoryItems(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const ids = Array.isArray(args.ids)
    ? args.ids.map((v) => String(v).trim()).filter(Boolean)
    : [];
  const names = Array.isArray(args.names)
    ? args.names.map((v) => String(v).trim()).filter(Boolean)
    : [];

  if (ids.length === 0 && names.length === 0) {
    return { ok: false, resultMessage: '请提供要删除的食材 ID 或名称。' };
  }

  let deletedCount = 0;

  for (const id of ids) {
    const res = await db.prepare(`DELETE FROM inventory_items WHERE id = ?`).bind(id).run();
    deletedCount += res.meta?.changes ?? 0;
  }

  for (const name of names) {
    const res = await db
      .prepare(`DELETE FROM inventory_items WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))`)
      .bind(name)
      .run();
    deletedCount += res.meta?.changes ?? 0;
  }

  if (deletedCount === 0) {
    return { ok: true, resultMessage: '未找到匹配的食材条目（可能已被删除）。' };
  }

  return { ok: true, resultMessage: `已删除 ${deletedCount} 条食材记录。` };
}

async function execCreateRecipe(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const title = asNonEmptyString(args.title);
  if (!title) {
    return { ok: false, resultMessage: '缺少食谱标题（title）。' };
  }

  const recipeId = generateId('recipe');
  const now = nowIso();
  const categoryRaw = asNonEmptyString(args.category) as MealCategory | undefined;
  const category: MealCategory =
    categoryRaw && VALID_MEAL_CATEGORIES.has(categoryRaw) ? categoryRaw : 'other';
  const imageKeyRaw = asNonEmptyString(args.imageKey) as RecipeImageKey | undefined;
  const imageKey: RecipeImageKey =
    imageKeyRaw && VALID_IMAGE_KEYS.has(imageKeyRaw) ? imageKeyRaw : inferImageKey(category);

  const prepMinutes = Math.max(0, Math.round(asOptionalNumber(args.prepMinutes) ?? 5));
  const cookMinutes = Math.max(0, Math.round(asOptionalNumber(args.cookMinutes) ?? 12));
  const calories = Math.max(0, Math.round(asOptionalNumber(args.calories) ?? 520));
  const proteinGrams = Math.max(0, Math.round(asOptionalNumber(args.proteinGrams) ?? 24));

  const equipmentNames = normalizeStringList(args.requiredEquipmentNames);
  const coreEquipmentIds = await resolveEquipmentIdsByNames(db, equipmentNames);
  const requiredIngredients = normalizeIngredients(args.requiredIngredients);
  const steps = normalizeSteps(args.steps, recipeId);

  await db
    .prepare(
      `INSERT INTO recipes (
        id, title, subtitle, category, is_featured_tonight, is_fresh_rotation,
        prep_minutes, cook_minutes, calories, protein_grams, image_key,
        core_equipment_ids_json, existing_condiment_ids_json, required_addition_ids_json,
        required_ingredients_json, flavor_formula, sauce_division_note,
        anti_fail_rule, solo_portion_note, steps_json,
        rating, cook_count, last_cooked_at, is_archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      recipeId,
      title,
      asNonEmptyString(args.subtitle) ?? '一人食定制家常菜',
      category,
      0,
      1,
      prepMinutes,
      cookMinutes,
      calories,
      proteinGrams,
      imageKey,
      JSON.stringify(coreEquipmentIds),
      '[]',
      '[]',
      JSON.stringify(requiredIngredients),
      asNonEmptyString(args.flavorFormula) ?? '',
      asNonEmptyString(args.sauceDivisionNote) ?? '',
      asNonEmptyString(args.antiFailRule) ?? '',
      asNonEmptyString(args.soloPortionNote) ?? '标准一人食份量',
      JSON.stringify(steps),
      null,
      0,
      null,
      0,
      now,
      now
    )
    .run();

  return {
    ok: true,
    resultMessage: `已新增食谱《${title}》（ID: ${recipeId}，共 ${steps.length} 步）。`,
  };
}

async function execUpdateRecipe(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const recipeId = asNonEmptyString(args.recipeId);
  const patchRaw = args.patch;
  if (!recipeId || !patchRaw || typeof patchRaw !== 'object') {
    return { ok: false, resultMessage: '缺少食谱 ID（recipeId）或修改字段（patch）。' };
  }

  let existing = await db
    .prepare(`SELECT * FROM recipes WHERE id = ?`)
    .bind(recipeId)
    .first<RecipeRow>();

  if (!existing) {
    existing = await db
      .prepare(`SELECT * FROM recipes WHERE LOWER(TRIM(title)) = LOWER(TRIM(?)) LIMIT 1`)
      .bind(recipeId)
      .first<RecipeRow>();
  }

  if (!existing) {
    return { ok: false, resultMessage: `未找到食谱「${recipeId}」。` };
  }

  const patch = patchRaw as Record<string, unknown>;
  const categoryRaw = asNonEmptyString(patch.category) as MealCategory | undefined;
  const imageKeyRaw = asNonEmptyString(patch.imageKey) as RecipeImageKey | undefined;

  const nextTitle = asNonEmptyString(patch.title) ?? existing.title;
  const nextSubtitle = asNonEmptyString(patch.subtitle) ?? existing.subtitle;
  const nextCategory =
    categoryRaw && VALID_MEAL_CATEGORIES.has(categoryRaw) ? categoryRaw : existing.category;
  const nextPrepMinutes =
    asOptionalNumber(patch.prepMinutes) !== undefined
      ? Math.max(0, Math.round(asOptionalNumber(patch.prepMinutes)!))
      : existing.prep_minutes;
  const nextCookMinutes =
    asOptionalNumber(patch.cookMinutes) !== undefined
      ? Math.max(0, Math.round(asOptionalNumber(patch.cookMinutes)!))
      : existing.cook_minutes;
  const nextCalories =
    asOptionalNumber(patch.calories) !== undefined
      ? Math.max(0, Math.round(asOptionalNumber(patch.calories)!))
      : existing.calories;
  const nextProtein =
    asOptionalNumber(patch.proteinGrams) !== undefined
      ? Math.max(0, Math.round(asOptionalNumber(patch.proteinGrams)!))
      : existing.protein_grams;
  const nextImageKey =
    imageKeyRaw && VALID_IMAGE_KEYS.has(imageKeyRaw) ? imageKeyRaw : existing.image_key;
  const nextFlavorFormula =
    asNonEmptyString(patch.flavorFormula) ?? existing.flavor_formula;
  const nextSauceDivision =
    asNonEmptyString(patch.sauceDivisionNote) ?? existing.sauce_division_note;
  const nextAntiFail = asNonEmptyString(patch.antiFailRule) ?? existing.anti_fail_rule;
  const nextSoloPortion =
    asNonEmptyString(patch.soloPortionNote) ?? existing.solo_portion_note;

  const nextCoreEquipmentJson =
    patch.requiredEquipmentNames !== undefined
      ? JSON.stringify(
          await resolveEquipmentIdsByNames(db, normalizeStringList(patch.requiredEquipmentNames))
        )
      : existing.core_equipment_ids_json;

  const nextIngredientsJson =
    patch.requiredIngredients !== undefined
      ? JSON.stringify(normalizeIngredients(patch.requiredIngredients))
      : existing.required_ingredients_json;

  const nextStepsJson =
    patch.steps !== undefined
      ? JSON.stringify(normalizeSteps(patch.steps, existing.id))
      : existing.steps_json;

  await db
    .prepare(
      `UPDATE recipes
       SET title = ?, subtitle = ?, category = ?, prep_minutes = ?, cook_minutes = ?,
           calories = ?, protein_grams = ?, image_key = ?, core_equipment_ids_json = ?,
           required_ingredients_json = ?, flavor_formula = ?, sauce_division_note = ?,
           anti_fail_rule = ?, solo_portion_note = ?, steps_json = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      nextTitle,
      nextSubtitle,
      nextCategory,
      nextPrepMinutes,
      nextCookMinutes,
      nextCalories,
      nextProtein,
      nextImageKey,
      nextCoreEquipmentJson,
      nextIngredientsJson,
      nextFlavorFormula,
      nextSauceDivision,
      nextAntiFail,
      nextSoloPortion,
      nextStepsJson,
      nowIso(),
      existing.id
    )
    .run();

  return { ok: true, resultMessage: `已更新食谱《${nextTitle}》。` };
}

async function execDeleteRecipe(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const recipeId = asNonEmptyString(args.recipeId);
  if (!recipeId) {
    return { ok: false, resultMessage: '缺少要删除的食谱 ID（recipeId）。' };
  }

  const existing = await db
    .prepare(`SELECT id, title FROM recipes WHERE id = ?`)
    .bind(recipeId)
    .first<{ id: string; title: string }>();

  if (!existing) {
    return { ok: false, resultMessage: `未找到食谱「${recipeId}」。` };
  }

  await db.prepare(`DELETE FROM recipes WHERE id = ?`).bind(existing.id).run();
  return { ok: true, resultMessage: `已删除食谱《${existing.title}》。` };
}

async function execUpsertMealPlan(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const rawPlans = args.plans;
  if (!Array.isArray(rawPlans) || rawPlans.length === 0) {
    return { ok: false, resultMessage: '缺少有效的排期列表（plans）。' };
  }

  const recipesRes = await db
    .prepare(`SELECT id, title, category FROM recipes WHERE is_archived = 0`)
    .all<{ id: string; title: string; category: MealCategory }>();
  const allRecipes = recipesRes.results ?? [];

  const now = nowIso();
  const touchedDates: string[] = [];

  for (const raw of rawPlans) {
    if (!raw || typeof raw !== 'object') continue;
    const plan = raw as Record<string, unknown>;
    const planDate = asNonEmptyString(plan.planDate);
    if (!planDate || !/^\d{4}-\d{2}-\d{2}$/.test(planDate)) continue;

    const mealTypeRaw = asNonEmptyString(plan.mealType) as MealType | undefined;
    const mealType: MealType =
      mealTypeRaw && VALID_MEAL_TYPES.has(mealTypeRaw) ? mealTypeRaw : 'dinner';
    const modeRaw = asNonEmptyString(plan.mode) as MealPlanMode | undefined;
    const mode: MealPlanMode = modeRaw && VALID_MEAL_MODES.has(modeRaw) ? modeRaw : 'cook';

    let matchedRecipe: { id: string; title: string; category: MealCategory } | undefined;
    if (mode === 'cook') {
      const requestedRecipeId = asNonEmptyString(plan.recipeId);
      const requestedRecipeTitle = asNonEmptyString(plan.recipeTitle);

      if (requestedRecipeId) {
        matchedRecipe = allRecipes.find((r) => r.id === requestedRecipeId);
      }
      if (!matchedRecipe && requestedRecipeTitle) {
        const needle = requestedRecipeTitle.toLowerCase();
        matchedRecipe =
          allRecipes.find((r) => r.title.toLowerCase() === needle) ??
          allRecipes.find(
            (r) => r.title.toLowerCase().includes(needle) || needle.includes(r.title.toLowerCase())
          );
      }
    }

    const recipeId = mode === 'cook' ? matchedRecipe?.id ?? null : null;
    const riceFlagRaw = asNonEmptyString(plan.ricePrepFlag) as RicePrepFlag | undefined;
    const ricePrepFlag: RicePrepFlag =
      riceFlagRaw && VALID_RICE_FLAGS.has(riceFlagRaw)
        ? riceFlagRaw
        : mode === 'cook'
          ? inferRicePrepFlag(matchedRecipe?.category)
          : 'noodle_or_porridge';

    const focusLabel =
      asNonEmptyString(plan.focusLabel) ??
      (mode === 'cook'
        ? matchedRecipe?.title ?? asNonEmptyString(plan.recipeTitle) ?? '自制晚餐'
        : mode === 'eat_out'
          ? '外食放松'
          : '轻断食/跳过');
    const prepChainNote = asNonEmptyString(plan.prepChainNote) ?? '';

    const existing = await db
      .prepare(`SELECT id FROM meal_plans WHERE plan_date = ? AND meal_type = ?`)
      .bind(planDate, mealType)
      .first<{ id: string }>();

    if (existing) {
      await db
        .prepare(
          `UPDATE meal_plans
           SET mode = ?, recipe_id = ?, focus_label = ?, prep_chain_note = ?,
               rice_prep_flag = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(mode, recipeId, focusLabel, prepChainNote, ricePrepFlag, now, existing.id)
        .run();
    } else {
      const id = `plan_${planDate}_${mealType}`;
      await db
        .prepare(
          `INSERT INTO meal_plans (
            id, plan_date, meal_type, mode, recipe_id, focus_label,
            prep_chain_note, rice_prep_flag, completed, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, planDate, mealType, mode, recipeId, focusLabel, prepChainNote, ricePrepFlag, 0, now, now)
        .run();
    }

    touchedDates.push(planDate);
  }

  if (touchedDates.length === 0) {
    return { ok: false, resultMessage: '排期日期格式无效，需为 YYYY-MM-DD。' };
  }

  return {
    ok: true,
    resultMessage: `已更新 ${touchedDates.length} 天饮食排期（${touchedDates.join('、')}）。`,
  };
}

async function execUpsertKitchenMemory(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const categoryRaw = asNonEmptyString(args.category) as MemoryCategory | undefined;
  const title = asNonEmptyString(args.title);
  const content = asNonEmptyString(args.content);

  if (!categoryRaw || !VALID_MEMORY_CATEGORIES.has(categoryRaw) || !title || !content) {
    return { ok: false, resultMessage: '缺少有效的记忆分类、标题或内容。' };
  }

  const cooldownDays = asOptionalNumber(args.cooldownDays);
  const cooldownUntil =
    categoryRaw === 'cooldown'
      ? getChinaDateString(Math.max(1, Math.round(cooldownDays ?? 14)))
      : cooldownDays !== undefined && cooldownDays > 0
        ? getChinaDateString(Math.max(1, Math.round(cooldownDays)))
        : null;

  const requestedId = asNonEmptyString(args.id);
  let existing: { id: string } | null = null;
  if (requestedId) {
    existing = await db
      .prepare(`SELECT id FROM kitchen_memories WHERE id = ?`)
      .bind(requestedId)
      .first<{ id: string }>();
  }
  if (!existing) {
    existing = await db
      .prepare(
        `SELECT id FROM kitchen_memories
         WHERE category = ? AND LOWER(TRIM(title)) = LOWER(TRIM(?))
         LIMIT 1`
      )
      .bind(categoryRaw, title)
      .first<{ id: string }>();
  }

  const now = nowIso();
  if (existing) {
    await db
      .prepare(
        `UPDATE kitchen_memories
         SET category = ?, title = ?, content = ?, is_active = 1,
             cooldown_until = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(categoryRaw, title, content, cooldownUntil, now, existing.id)
      .run();

    return {
      ok: true,
      resultMessage: `已更新厨房记忆「${title}」${cooldownUntil ? `（冷却至 ${cooldownUntil}）` : ''}。`,
    };
  }

  const id = requestedId ?? generateId(`mem_${categoryRaw}`);
  await db
    .prepare(
      `INSERT INTO kitchen_memories (
        id, category, title, content, structured_meta_json, is_active,
        cooldown_until, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, categoryRaw, title, content, null, 1, cooldownUntil, 100, now, now)
    .run();

  return {
    ok: true,
    resultMessage: `已新增厨房记忆「${title}」${cooldownUntil ? `（冷却至 ${cooldownUntil}）` : ''}。`,
  };
}

async function execUpsertEquipment(
  db: D1Database,
  args: Record<string, unknown>
): Promise<WriteExecutionResult> {
  const name = asNonEmptyString(args.name);
  const statusRaw = asNonEmptyString(args.status) as EquipmentStatus | undefined;
  if (!name || !statusRaw || !VALID_EQUIPMENT_STATUSES.has(statusRaw)) {
    return { ok: false, resultMessage: '缺少有效的厨具名称或状态。' };
  }

  const requestedId = asNonEmptyString(args.id);
  let existing: {
    id: string;
    spec: string;
    capabilities_json: string;
    restrictions_json: string;
    usage_tip: string;
  } | null = null;

  if (requestedId) {
    existing = await db
      .prepare(`SELECT id, spec, capabilities_json, restrictions_json, usage_tip FROM equipment WHERE id = ?`)
      .bind(requestedId)
      .first();
  }
  if (!existing) {
    existing = await db
      .prepare(
        `SELECT id, spec, capabilities_json, restrictions_json, usage_tip
         FROM equipment
         WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))
         LIMIT 1`
      )
      .bind(name)
      .first();
  }

  const spec = asNonEmptyString(args.spec);
  const capabilities = normalizeStringList(args.capabilities);
  const restrictions = normalizeStringList(args.restrictions);
  const usageTip = asNonEmptyString(args.usageTip);
  const now = nowIso();

  if (existing) {
    await db
      .prepare(
        `UPDATE equipment
         SET name = ?, status = ?, spec = ?, capabilities_json = ?,
             restrictions_json = ?, usage_tip = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        name,
        statusRaw,
        spec ?? existing.spec,
        capabilities !== undefined ? JSON.stringify(capabilities) : existing.capabilities_json,
        restrictions !== undefined ? JSON.stringify(restrictions) : existing.restrictions_json,
        usageTip ?? existing.usage_tip,
        now,
        existing.id
      )
      .run();

    return {
      ok: true,
      resultMessage: `已更新厨具「${name}」（状态：${EQUIPMENT_STATUS_LABELS[statusRaw]}）。`,
    };
  }

  const id = requestedId ?? generateId('equip');
  await db
    .prepare(
      `INSERT INTO equipment (
        id, name, status, spec, capabilities_json, restrictions_json,
        usage_tip, estimated_price, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      name,
      statusRaw,
      spec ?? '',
      JSON.stringify(capabilities ?? []),
      JSON.stringify(restrictions ?? []),
      usageTip ?? '',
      0,
      50,
      now,
      now
    )
    .run();

  return {
    ok: true,
    resultMessage: `已新增厨具「${name}」（状态：${EQUIPMENT_STATUS_LABELS[statusRaw]}）。`,
  };
}

/**
 * Executes a single user-approved write ToolProposalItem against D1 SQLite.
 */
export async function executeWriteProposal(
  db: D1Database,
  proposal: ToolProposalItem
): Promise<WriteExecutionResult> {
  const args = proposal.args ?? {};

  try {
    switch (proposal.toolName) {
      case 'upsert_inventory_items':
        return await execUpsertInventoryItems(db, args);
      case 'delete_inventory_items':
        return await execDeleteInventoryItems(db, args);
      case 'create_recipe':
        return await execCreateRecipe(db, args);
      case 'update_recipe':
        return await execUpdateRecipe(db, args);
      case 'delete_recipe':
        return await execDeleteRecipe(db, args);
      case 'upsert_meal_plan':
        return await execUpsertMealPlan(db, args);
      case 'upsert_kitchen_memory':
        return await execUpsertKitchenMemory(db, args);
      case 'upsert_equipment':
        return await execUpsertEquipment(db, args);
      default:
        return {
          ok: false,
          resultMessage: `不支持的写入操作类型：${proposal.toolName}`,
        };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      resultMessage: `执行「${proposal.summary || proposal.toolName}」时发生数据库错误：${message}`,
    };
  }
}
