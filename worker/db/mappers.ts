import type {
  AiMessage,
  AiMessageRole,
  AiSession,
  ConsumedInventoryDelta,
  CookingLog,
  CookingRating,
  CookingStep,
  EquipmentItem,
  EquipmentStatus,
  InventoryCategory,
  InventoryItem,
  InventoryManageMode,
  InventoryPriorityTier,
  KitchenMemory,
  MealCategory,
  MealPlan,
  MealPlanMode,
  MealType,
  MemoryCategory,
  Recipe,
  RecipeImageKey,
  RecipeIngredient,
  RicePrepFlag,
  StockStatus,
  StorageLocation,
  ToolProposalItem,
} from '../../shared/types';

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getChinaDateString(offsetDays: number = 0): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  const target = new Date(Date.now() + chinaOffsetMs + offsetDays * 86_400_000);
  return target.toISOString().slice(0, 10);
}

export function addDaysToDate(dateStr: string, days: number): string {
  const base = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    return getChinaDateString(days);
  }
  const shifted = new Date(base.getTime() + days * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

export function generateId(prefix: string): string {
  const shortUuid = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}_${shortUuid}`;
}

export interface MemoryRow {
  id: string;
  category: string;
  title: string;
  content: string;
  structured_meta_json: string | null;
  is_active: number;
  cooldown_until: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export function mapMemoryRow(row: MemoryRow): KitchenMemory {
  return {
    id: row.id,
    category: row.category as MemoryCategory,
    title: row.title,
    content: row.content,
    structuredMeta: safeJsonParse<Record<string, unknown> | null>(
      row.structured_meta_json,
      null
    ),
    isActive: row.is_active === 1,
    cooldownUntil: row.cooldown_until ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface EquipmentRow {
  id: string;
  name: string;
  status: string;
  spec: string;
  capabilities_json: string;
  restrictions_json: string;
  usage_tip: string;
  estimated_price: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export function mapEquipmentRow(row: EquipmentRow): EquipmentItem {
  return {
    id: row.id,
    name: row.name,
    status: row.status as EquipmentStatus,
    spec: row.spec ?? '',
    capabilities: safeJsonParse<string[]>(row.capabilities_json, []),
    restrictions: safeJsonParse<string[]>(row.restrictions_json, []),
    usageTip: row.usage_tip ?? '',
    estimatedPrice: Number(row.estimated_price ?? 0),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface InventoryRow {
  id: string;
  name: string;
  category: string;
  manage_mode: string;
  quantity: number | null;
  unit: string | null;
  stock_status: string;
  storage: string;
  in_stock: number;
  on_shopping_list: number;
  priority: string;
  purchased_at: string | null;
  shelf_life_days: number | null;
  estimated_price: number;
  spec: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export function mapInventoryRow(row: InventoryRow): InventoryItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category as InventoryCategory,
    manageMode: row.manage_mode as InventoryManageMode,
    quantity: row.quantity === null || row.quantity === undefined ? null : Number(row.quantity),
    unit: row.unit ?? null,
    stockStatus: row.stock_status as StockStatus,
    storage: row.storage as StorageLocation,
    inStock: row.in_stock === 1,
    onShoppingList: row.on_shopping_list === 1,
    priority: (row.priority || 'tier3_pantry') as InventoryPriorityTier,
    purchasedAt: row.purchased_at ?? null,
    shelfLifeDays:
      row.shelf_life_days === null || row.shelf_life_days === undefined
        ? null
        : Number(row.shelf_life_days),
    estimatedPrice: Number(row.estimated_price ?? 0),
    spec: row.spec ?? '',
    note: row.note ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface RecipeRow {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  is_featured_tonight: number;
  is_fresh_rotation: number;
  prep_minutes: number;
  cook_minutes: number;
  calories: number;
  protein_grams: number;
  image_key: string;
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
  is_archived: number;
  created_at: string;
  updated_at: string;
}

export function mapRecipeRow(row: RecipeRow): Recipe {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle ?? '',
    category: row.category as MealCategory,
    isFeaturedTonight: row.is_featured_tonight === 1,
    isFreshRotation: row.is_fresh_rotation === 1,
    prepMinutes: Number(row.prep_minutes ?? 5),
    cookMinutes: Number(row.cook_minutes ?? 10),
    calories: Number(row.calories ?? 500),
    proteinGrams: Number(row.protein_grams ?? 20),
    imageKey: (row.image_key || 'stir_fry') as RecipeImageKey,
    coreEquipmentIds: safeJsonParse<string[]>(row.core_equipment_ids_json, []),
    existingCondimentIds: safeJsonParse<string[]>(row.existing_condiment_ids_json, []),
    requiredAdditionIds: safeJsonParse<string[]>(row.required_addition_ids_json, []),
    requiredIngredients: safeJsonParse<RecipeIngredient[]>(row.required_ingredients_json, []),
    flavorFormula: row.flavor_formula ?? '',
    sauceDivisionNote: row.sauce_division_note ?? '',
    antiFailRule: row.anti_fail_rule ?? '',
    soloPortionNote: row.solo_portion_note ?? '',
    steps: safeJsonParse<CookingStep[]>(row.steps_json, []),
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    cookCount: Number(row.cook_count ?? 0),
    lastCookedAt: row.last_cooked_at ?? null,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface MealPlanRow {
  id: string;
  plan_date: string;
  meal_type: string;
  mode: string;
  recipe_id: string | null;
  focus_label: string;
  prep_chain_note: string;
  rice_prep_flag: string;
  completed: number;
  created_at: string;
  updated_at: string;
}

export function mapMealPlanRow(row: MealPlanRow): MealPlan {
  return {
    id: row.id,
    planDate: row.plan_date,
    mealType: row.meal_type as MealType,
    mode: row.mode as MealPlanMode,
    recipeId: row.recipe_id ?? null,
    focusLabel: row.focus_label ?? '',
    prepChainNote: row.prep_chain_note ?? '',
    ricePrepFlag: (row.rice_prep_flag || 'noodle_or_porridge') as RicePrepFlag,
    completed: row.completed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface CookingLogRow {
  id: string;
  recipe_id: string | null;
  recipe_title: string;
  meal_plan_id: string | null;
  cooked_at: string;
  rating: string;
  notes: string;
  consumed_items_json: string;
  created_at: string;
}

export function mapCookingLogRow(row: CookingLogRow): CookingLog {
  return {
    id: row.id,
    recipeId: row.recipe_id ?? null,
    recipeTitle: row.recipe_title,
    mealPlanId: row.meal_plan_id ?? null,
    cookedAt: row.cooked_at,
    rating: row.rating as CookingRating,
    notes: row.notes ?? '',
    consumedItems: safeJsonParse<ConsumedInventoryDelta[]>(row.consumed_items_json, []),
    createdAt: row.created_at,
  };
}

export interface AiSessionRow {
  id: string;
  title: string;
  model: string | null;
  created_at: string;
  updated_at: string;
}

export function mapAiSessionRow(row: AiSessionRow): AiSession {
  return {
    id: row.id,
    title: row.title,
    model: row.model ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface AiMessageRow {
  id: string;
  session_id: string;
  role: string;
  content: string;
  reasoning_content: string | null;
  image_url: string | null;
  model_used: string | null;
  tool_proposals_json: string | null;
  created_at: string;
}

export function mapAiMessageRow(row: AiMessageRow): AiMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role as AiMessageRole,
    content: row.content ?? '',
    reasoningContent: row.reasoning_content ?? null,
    imageUrl: row.image_url ?? null,
    modelUsed: row.model_used ?? null,
    toolProposals: safeJsonParse<ToolProposalItem[] | null>(
      row.tool_proposals_json,
      null
    ),
    createdAt: row.created_at,
  };
}

export async function fetchAllKitchenData(db: D1Database): Promise<{
  memories: KitchenMemory[];
  equipment: EquipmentItem[];
  inventory: InventoryItem[];
  recipes: Recipe[];
  mealPlans: MealPlan[];
  cookingLogs: CookingLog[];
}> {
  const [memoriesRes, equipmentRes, inventoryRes, recipesRes, mealPlansRes, logsRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT * FROM kitchen_memories ORDER BY category ASC, sort_order ASC, created_at ASC`
        )
        .all<MemoryRow>(),
      db
        .prepare(`SELECT * FROM equipment ORDER BY sort_order ASC, created_at ASC`)
        .all<EquipmentRow>(),
      db
        .prepare(
          `SELECT * FROM inventory_items ORDER BY in_stock DESC, on_shopping_list DESC, category ASC, created_at ASC`
        )
        .all<InventoryRow>(),
      db
        .prepare(
          `SELECT * FROM recipes WHERE is_archived = 0 ORDER BY is_featured_tonight DESC, category ASC, created_at ASC`
        )
        .all<RecipeRow>(),
      db
        .prepare(`SELECT * FROM meal_plans ORDER BY plan_date ASC, meal_type ASC`)
        .all<MealPlanRow>(),
      db
        .prepare(`SELECT * FROM cooking_logs ORDER BY cooked_at DESC, created_at DESC LIMIT 50`)
        .all<CookingLogRow>(),
    ]);

  return {
    memories: (memoriesRes.results ?? []).map(mapMemoryRow),
    equipment: (equipmentRes.results ?? []).map(mapEquipmentRow),
    inventory: (inventoryRes.results ?? []).map(mapInventoryRow),
    recipes: (recipesRes.results ?? []).map(mapRecipeRow),
    mealPlans: (mealPlansRes.results ?? []).map(mapMealPlanRow),
    cookingLogs: (logsRes.results ?? []).map(mapCookingLogRow),
  };
}
