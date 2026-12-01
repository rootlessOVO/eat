// Canonical shared TypeScript contracts for "一味独食" (Cloudflare Worker + React SPA)

export type MemoryCategory =
  | 'preference'
  | 'taboo'
  | 'sauce_guide'
  | 'iron_rule'
  | 'cooldown';

export interface KitchenMemory {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  structuredMeta?: Record<string, unknown> | null;
  isActive: boolean;
  cooldownUntil?: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type EquipmentStatus = 'owned' | 'wishlist' | 'idle';

export interface EquipmentItem {
  id: string;
  name: string;
  status: EquipmentStatus;
  spec: string;
  capabilities: string[];
  restrictions: string[];
  usageTip: string;
  estimatedPrice: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type InventoryCategory = 'fresh' | 'staple' | 'condiment';
export type InventoryManageMode = 'portion' | 'status';
export type StockStatus = 'plenty' | 'low' | 'out';
export type StorageLocation = 'fridge' | 'freezer' | 'pantry';
export type InventoryPriorityTier =
  | 'owned'
  | 'tier1_must'
  | 'tier2_upgrade'
  | 'tier3_pantry';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  manageMode: InventoryManageMode;
  quantity: number | null;
  unit: string | null;
  stockStatus: StockStatus;
  storage: StorageLocation;
  inStock: boolean;
  onShoppingList: boolean;
  priority: InventoryPriorityTier;
  purchasedAt: string | null;
  shelfLifeDays: number | null;
  estimatedPrice: number;
  spec: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type MealCategory =
  | 'qiangguo_noodles'
  | 'steamed_noodles'
  | 'rice_bowl'
  | 'fried_rice'
  | 'tofu_porridge'
  | 'other';

export type RecipeImageKey = 'noodles' | 'stir_fry' | 'tofu_porridge' | 'kitchen';

export type CookingStepPhase = 'prep' | 'wok' | 'rice_cooker' | 'steam' | 'plate';

export interface CookingStep {
  id: string;
  phase: CookingStepPhase;
  deviceLabel: string;
  title: string;
  detail: string;
  durationSeconds: number;
  parallelTip?: string;
}

export interface RecipeIngredient {
  inventoryItemId?: string | null;
  name: string;
  amount: string;
  optional?: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  subtitle: string;
  category: MealCategory;
  isFeaturedTonight: boolean;
  isFreshRotation: boolean;
  prepMinutes: number;
  cookMinutes: number;
  calories: number;
  proteinGrams: number;
  imageKey: RecipeImageKey;
  coreEquipmentIds: string[];
  existingCondimentIds: string[];
  requiredAdditionIds: string[];
  requiredIngredients: RecipeIngredient[];
  flavorFormula: string;
  sauceDivisionNote: string;
  antiFailRule: string;
  soloPortionNote: string;
  steps: CookingStep[];
  rating: number | null;
  cookCount: number;
  lastCookedAt: string | null;
  isArchived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MealPlanMode = 'cook' | 'eat_out' | 'skip';
export type MealType = 'dinner' | 'lunch' | 'breakfast';
export type RicePrepFlag =
  | 'cook_two_portions'
  | 'use_chilled_rice'
  | 'noodle_or_porridge';

export interface MealPlan {
  id: string;
  planDate: string; // YYYY-MM-DD
  mealType: MealType;
  mode: MealPlanMode;
  recipeId: string | null;
  focusLabel: string;
  prepChainNote: string;
  ricePrepFlag: RicePrepFlag;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CookingRating = 'great' | 'ok' | 'fail';

export interface ConsumedInventoryDelta {
  inventoryItemId?: string;
  name: string;
  deltaQuantity?: number;
  newStockStatus?: StockStatus;
}

export interface CookingLog {
  id: string;
  recipeId: string | null;
  recipeTitle: string;
  mealPlanId: string | null;
  cookedAt: string;
  rating: CookingRating;
  notes: string;
  consumedItems: ConsumedInventoryDelta[];
  createdAt: string;
}

export interface AiRelaySettings {
  baseUrl: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  defaultModel: string;
  visionModel: string;
  modelPresets: string[];
  source: 'db' | 'env';
}

export interface AiRelaySettingsInput {
  baseUrl?: string;
  apiKey?: string;
  defaultModel?: string;
  visionModel?: string;
  modelPresets?: string[];
}

export type ToolProposalStatus = 'pending' | 'confirmed' | 'rejected';

export interface ToolProposalItem {
  id: string;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  status: ToolProposalStatus;
  resultMessage?: string;
}

export interface ToolProposal {
  proposalId: string;
  sessionId: string;
  messageId: string;
  items: ToolProposalItem[];
  createdAt: string;
}

export interface AiSession {
  id: string;
  title: string;
  model: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AiMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface AiMessage {
  id: string;
  sessionId: string;
  role: AiMessageRole;
  content: string;
  reasoningContent?: string | null;
  imageUrl?: string | null;
  modelUsed?: string | null;
  toolProposals?: ToolProposalItem[] | null;
  createdAt: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user?: {
    role: 'owner';
  };
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  timestamp: string;
  database: 'ok' | 'error';
}
