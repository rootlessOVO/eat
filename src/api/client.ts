import type {
  AiRelaySettings,
  AiRelaySettingsInput,
  AuthSessionResponse,
  CookingLog,
  CookingRating,
  EquipmentItem,
  InventoryItem,
  KitchenMemory,
  MealPlan,
  MealPlanMode,
  MealType,
  Recipe,
  RicePrepFlag,
  StockStatus,
} from '../../shared/types';

export interface AuthMeResponse extends AuthSessionResponse {
  authRequired?: boolean;
}

export interface BootstrapResponse {
  memories: KitchenMemory[];
  equipment: EquipmentItem[];
  inventory: InventoryItem[];
  recipes: Recipe[];
  mealPlans: MealPlan[];
  cookingLogs: CookingLog[];
  aiSettings: AiRelaySettings;
}

export interface MealPlanUpsertInput {
  planDate: string;
  mealType?: MealType;
  mode: MealPlanMode;
  recipeId?: string | null;
  focusLabel?: string;
  prepChainNote?: string;
  ricePrepFlag?: RicePrepFlag;
  completed?: boolean;
}

export interface CreateCookingLogInput {
  recipeId: string;
  cookedDate?: string;
  mealPlanId?: string;
  rating: CookingRating;
  notes?: string;
  deductions?: Array<{
    itemId: string;
    deltaQuantity?: number;
    newStockStatus?: StockStatus;
  }>;
  addIronRule?: {
    title: string;
    content: string;
  };
  addCooldown?: {
    title: string;
    days: number;
  };
}

export interface AiSettingsTestInput {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface AiSettingsTestResponse {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  message?: string;
  error?: string;
}

export const EXPORT_JSON_URL = '/api/export/json';
export const EXPORT_MARKDOWN_URL = '/api/export/markdown';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function defaultErrorMessageForStatus(status: number): string {
  switch (status) {
    case 400:
      return '请求参数有误，请检查后重试';
    case 401:
      return '登录状态已过期，请重新输入访问密码';
    case 403:
      return '没有权限执行该操作';
    case 404:
      return '请求的资源不存在';
    case 429:
      return '请求过于频繁，请稍后再试';
    default:
      return status >= 500
        ? '服务器开小差了，请稍后重试'
        : `请求失败（状态码 ${status}）`;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: { notifyOn401?: boolean } = {}
): Promise<T> {
  const { notifyOn401 = true } = options;
  const headers = new Headers(init.headers);

  const hasBody = init.body !== undefined && init.body !== null;
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (hasBody && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('网络连接失败，请检查网络或本地服务状态', 0, 'NETWORK_ERROR');
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  let payload: unknown = null;
  if (response.status !== 204) {
    if (isJson) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    } else {
      try {
        const text = await response.text();
        payload = text ? { message: text } : null;
      } catch {
        payload = null;
      }
    }
  }

  if (!response.ok) {
    const errObj =
      payload && typeof payload === 'object'
        ? (payload as { error?: unknown; message?: unknown; code?: unknown })
        : null;
    const message =
      (typeof errObj?.error === 'string' && errObj.error.trim()) ||
      (typeof errObj?.message === 'string' && errObj.message.trim()) ||
      defaultErrorMessageForStatus(response.status);
    const code = typeof errObj?.code === 'string' ? errObj.code : undefined;

    if (response.status === 401 && notifyOn401) {
      unauthorizedListeners.forEach((fn) => fn());
    }

    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}

// ============================================================================
// Auth API
// ============================================================================

export function getAuthMe(): Promise<AuthMeResponse> {
  return apiFetch<AuthMeResponse>('/api/auth/me', { method: 'GET' }, { notifyOn401: false });
}

export function login(password: string): Promise<AuthMeResponse> {
  return apiFetch<AuthMeResponse>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    },
    { notifyOn401: false }
  );
}

export function logout(): Promise<AuthMeResponse> {
  return apiFetch<AuthMeResponse>('/api/auth/logout', { method: 'POST' }, { notifyOn401: false });
}

// ============================================================================
// Bootstrap API
// ============================================================================

export function fetchBootstrap(): Promise<BootstrapResponse> {
  return apiFetch<BootstrapResponse>('/api/bootstrap', { method: 'GET' });
}

// ============================================================================
// Memories API
// ============================================================================

export function fetchMemories(): Promise<{ memories: KitchenMemory[] } | KitchenMemory[]> {
  return apiFetch('/api/memories', { method: 'GET' });
}

export function createMemory(
  input: Partial<KitchenMemory> & {
    category: KitchenMemory['category'];
    title: string;
    content: string;
  }
): Promise<{ memory: KitchenMemory }> {
  return apiFetch('/api/memories', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateMemory(
  id: string,
  patch: Partial<KitchenMemory>
): Promise<{ memory: KitchenMemory }> {
  return apiFetch(`/api/memories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteMemory(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/memories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ============================================================================
// Equipment API
// ============================================================================

export function fetchEquipment(): Promise<{ equipment: EquipmentItem[] } | EquipmentItem[]> {
  return apiFetch('/api/equipment', { method: 'GET' });
}

export function createEquipment(
  input: Partial<EquipmentItem> & { name: string }
): Promise<{ equipment: EquipmentItem }> {
  return apiFetch('/api/equipment', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateEquipment(
  id: string,
  patch: Partial<EquipmentItem>
): Promise<{ equipment: EquipmentItem }> {
  return apiFetch(`/api/equipment/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteEquipment(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/equipment/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ============================================================================
// Inventory API
// ============================================================================

export function fetchInventory(): Promise<{ inventory: InventoryItem[] } | InventoryItem[]> {
  return apiFetch('/api/inventory', { method: 'GET' });
}

export function createInventoryItem(
  input: Partial<InventoryItem> & { name: string; category: InventoryItem['category'] }
): Promise<{ item: InventoryItem }> {
  return apiFetch('/api/inventory', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateInventoryItem(
  id: string,
  patch: Partial<InventoryItem>
): Promise<{ item: InventoryItem }> {
  return apiFetch(`/api/inventory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteInventoryItem(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/inventory/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function batchPurchaseInventory(
  ids: string[]
): Promise<{ ok?: boolean; items?: InventoryItem[]; updatedCount?: number }> {
  return apiFetch('/api/inventory/batch-purchase', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

// ============================================================================
// Recipes API
// ============================================================================

export function fetchRecipes(): Promise<{ recipes: Recipe[] } | Recipe[]> {
  return apiFetch('/api/recipes', { method: 'GET' });
}

export function fetchRecipe(id: string): Promise<{ recipe: Recipe } | Recipe> {
  return apiFetch(`/api/recipes/${encodeURIComponent(id)}`, { method: 'GET' });
}

export function createRecipe(
  input: Partial<Recipe> & { title: string }
): Promise<{ recipe: Recipe }> {
  return apiFetch('/api/recipes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateRecipe(
  id: string,
  patch: Partial<Recipe>
): Promise<{ recipe: Recipe }> {
  return apiFetch(`/api/recipes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteRecipe(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/recipes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ============================================================================
// Meal Plans API
// ============================================================================

export function fetchMealPlans(params?: {
  from?: string;
  to?: string;
}): Promise<{ mealPlans: MealPlan[] } | MealPlan[]> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/api/meal-plans${suffix}`, { method: 'GET' });
}

export function upsertMealPlans(
  plans: MealPlanUpsertInput[]
): Promise<{ mealPlans?: MealPlan[]; plans?: MealPlan[] }> {
  return apiFetch('/api/meal-plans', {
    method: 'PUT',
    body: JSON.stringify({ plans }),
  });
}

export function upsertMealPlan(
  plan: MealPlanUpsertInput
): Promise<{ mealPlans?: MealPlan[]; plans?: MealPlan[] }> {
  return upsertMealPlans([plan]);
}

export function updateMealPlan(
  id: string,
  patch: Partial<MealPlan>
): Promise<{ mealPlan: MealPlan }> {
  return apiFetch(`/api/meal-plans/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteMealPlan(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/meal-plans/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ============================================================================
// Cooking Logs / Check-in API
// ============================================================================

export function fetchCookingLogs(
  limit = 30
): Promise<{ logs: CookingLog[] } | { cookingLogs: CookingLog[] } | CookingLog[]> {
  return apiFetch(`/api/cooking-logs?limit=${encodeURIComponent(String(limit))}`, {
    method: 'GET',
  });
}

export function createCookingLog(
  input: CreateCookingLogInput
): Promise<{ log: CookingLog }> {
  return apiFetch('/api/cooking-logs', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// ============================================================================
// AI Relay Settings API
// ============================================================================

export function fetchAiSettings(): Promise<AiRelaySettings> {
  return apiFetch<AiRelaySettings>('/api/settings/ai', { method: 'GET' });
}

export function updateAiSettings(
  input: AiRelaySettingsInput & { clearApiKey?: boolean }
): Promise<AiRelaySettings> {
  return apiFetch<AiRelaySettings>('/api/settings/ai', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function testAiSettings(
  input?: AiSettingsTestInput
): Promise<AiSettingsTestResponse> {
  return apiFetch<AiSettingsTestResponse>('/api/settings/ai/test', {
    method: 'POST',
    body: JSON.stringify(input ?? {}),
  });
}

// ============================================================================
// Date & Freshness Utilities (Asia/Shanghai)
// ============================================================================

const SHANGHAI_TZ = 'Asia/Shanghai';

export function getShanghaiTodayDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHANGHAI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function addDaysToDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + offsetDays);
  const next = new Date(utc);
  const yy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(next.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffDaysBetweenDateStrs(fromDateStr: string, toDateStr: string): number {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

export function formatChineseDateLabel(
  dateStr: string,
  todayStr: string = getShanghaiTodayDate()
): {
  relative: string;
  monthDay: string;
  weekday: string;
  full: string;
} {
  const [, mm, dd] = dateStr.split('-');
  const [y, m, d] = dateStr.split('-').map(Number);
  const weekdayIdx = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const weekday = weekdayNames[weekdayIdx] ?? '';
  const diff = diffDaysBetweenDateStrs(todayStr, dateStr);
  const relative =
    diff === 0 ? '今天' : diff === 1 ? '明天' : diff === 2 ? '后天' : '';
  const monthDay = `${mm}/${dd}`;
  const full = relative ? `${relative} ${monthDay} ${weekday}` : `${monthDay} ${weekday}`;
  return { relative, monthDay, weekday, full };
}

export function getDaysLeftUntilExpiry(
  purchasedAt: string | null,
  shelfLifeDays: number | null,
  todayStr: string = getShanghaiTodayDate()
): number | null {
  if (!purchasedAt || shelfLifeDays === null || shelfLifeDays <= 0) return null;
  const cleanPurchased = purchasedAt.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanPurchased)) return null;
  const elapsed = diffDaysBetweenDateStrs(cleanPurchased, todayStr);
  return shelfLifeDays - elapsed;
}
