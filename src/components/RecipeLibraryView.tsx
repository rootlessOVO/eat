import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  CookingStep,
  CookingStepPhase,
  EquipmentItem,
  InventoryItem,
  MealCategory,
  Recipe,
  RecipeImageKey,
  RecipeIngredient,
} from '../../shared/types';
import { RECIPE_IMAGE_MAP } from '../utils/recipeImages';

export interface RecipeLibraryViewProps {
  recipes: Recipe[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  onRefresh: () => Promise<void>;
  onCookNow: (recipeId: string) => void;
  onAskAi?: (prompt: string) => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | MealCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'qiangguo_noodles', label: '鲜湿炝锅面' },
  { id: 'steamed_noodles', label: '清爽蒸面' },
  { id: 'rice_bowl', label: '换新盖浇饭' },
  { id: 'fried_rice', label: '控蛋炒饭' },
  { id: 'tofu_porridge', label: '煎豆腐+小米粥' },
  { id: 'other', label: '其他' },
];

const STEP_PHASE_OPTIONS: Array<{ id: CookingStepPhase; label: string }> = [
  { id: 'prep', label: '备菜' },
  { id: 'wok', label: '铁锅' },
  { id: 'rice_cooker', label: '电饭煲' },
  { id: 'steam', label: '蒸制' },
  { id: 'plate', label: '出锅装盘' },
];

const IMAGE_KEY_OPTIONS: Array<{ id: RecipeImageKey; label: string }> = [
  { id: 'noodles', label: '鲜面/汤面' },
  { id: 'stir_fry', label: '猛火炒菜/炒饭' },
  { id: 'tofu_porridge', label: '煎豆腐/暖胃餐' },
  { id: 'kitchen', label: '厨房日常' },
];

function categoryLabel(category: MealCategory): string {
  switch (category) {
    case 'qiangguo_noodles':
      return '鲜湿炝锅面';
    case 'steamed_noodles':
      return '清爽蒸面';
    case 'rice_bowl':
      return '换新盖浇饭';
    case 'fried_rice':
      return '控蛋炒饭';
    case 'tofu_porridge':
      return '煎豆腐+小米粥';
    case 'other':
      return '其他';
  }
}

function getTodayShanghai(): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  return new Date(Date.now() + chinaOffsetMs).toISOString().slice(0, 10);
}

function getNext7DaysShanghai(): Array<{ date: string; label: string; shortLabel: string }> {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const result: Array<{ date: string; label: string; shortLabel: string }> = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(Date.now() + chinaOffsetMs + i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    const mm = iso.slice(5, 7);
    const dd = iso.slice(8, 10);
    const weekday = weekdays[d.getUTCDay()];
    const prefix = i === 0 ? '今天' : i === 1 ? '明天' : weekday;
    result.push({
      date: iso,
      label: `${prefix} ${mm}/${dd}`,
      shortLabel: i === 0 ? `今天 (${mm}/${dd})` : `${mm}/${dd} ${weekday}`,
    });
  }
  return result;
}

function daysSinceDate(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  const todayParts = getTodayShanghai().split('-').map(Number);
  if (parts.length !== 3 || todayParts.length !== 3) return null;
  const dMs = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const tMs = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
  return Math.max(0, Math.round((tMs - dMs) / 86_400_000));
}

function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/（.*?）|\(.*?\)/g, '')
    .replace(/[\s/·、,，]/g, '')
    .trim();
}

function isIngredientInStock(
  ing: RecipeIngredient,
  inStockItems: InventoryItem[]
): boolean {
  const normIng = normalizeName(ing.name);
  return inStockItems.some((inv) => {
    if (ing.inventoryItemId && inv.id === ing.inventoryItemId) return true;
    if (!normIng) return false;
    const normInv = normalizeName(inv.name);
    if (!normInv) return false;
    return normInv.includes(normIng) || normIng.includes(normInv);
  });
}

function evaluateReadiness(
  recipe: Recipe,
  inventory: InventoryItem[]
): {
  isReadyNow: boolean;
  missingNames: string[];
  requiredDetails: Array<{ ingredient: RecipeIngredient; inStock: boolean }>;
} {
  const inStockItems = inventory.filter((item) => item.inStock);

  if (recipe.requiredIngredients && recipe.requiredIngredients.length > 0) {
    const requiredDetails = recipe.requiredIngredients.map((ing) => ({
      ingredient: ing,
      inStock: isIngredientInStock(ing, inStockItems),
    }));
    const missingNames = requiredDetails
      .filter((d) => !d.ingredient.optional && !d.inStock)
      .map((d) => d.ingredient.name);
    return {
      isReadyNow: missingNames.length === 0,
      missingNames,
      requiredDetails,
    };
  }

  // Fallback to requiredAdditionIds if requiredIngredients is empty
  if (recipe.requiredAdditionIds && recipe.requiredAdditionIds.length > 0) {
    const inStockIds = new Set(inStockItems.map((i) => i.id));
    const missingIds = recipe.requiredAdditionIds.filter((id) => !inStockIds.has(id));
    const missingNames = missingIds.map((id) => {
      const found = inventory.find((i) => i.id === id);
      return found ? found.name.split('（')[0] : id;
    });
    return {
      isReadyNow: missingNames.length === 0,
      missingNames,
      requiredDetails: [],
    };
  }

  return {
    isReadyNow: true,
    missingNames: [],
    requiredDetails: [],
  };
}

async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      if (data.error) msg = data.error;
      else if (data.message) msg = data.message;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

interface RecipeFormState {
  id?: string;
  title: string;
  subtitle: string;
  category: MealCategory;
  imageKey: RecipeImageKey;
  isFreshRotation: boolean;
  isFeaturedTonight: boolean;
  prepMinutes: string;
  cookMinutes: string;
  calories: string;
  proteinGrams: string;
  flavorFormula: string;
  sauceDivisionNote: string;
  antiFailRule: string;
  soloPortionNote: string;
  coreEquipmentIds: string[];
  requiredIngredients: RecipeIngredient[];
  steps: CookingStep[];
}

function createEmptyRecipeForm(): RecipeFormState {
  return {
    title: '',
    subtitle: '',
    category: 'rice_bowl',
    imageKey: 'stir_fry',
    isFreshRotation: true,
    isFeaturedTonight: false,
    prepMinutes: '5',
    cookMinutes: '10',
    calories: '520',
    proteinGrams: '26',
    flavorFormula: '',
    sauceDivisionNote: '',
    antiFailRule: '',
    soloPortionNote: '一人食刚刚好，不留隔夜剩菜。',
    coreEquipmentIds: [],
    requiredIngredients: [{ name: '', amount: '', inventoryItemId: null, optional: false }],
    steps: [
      {
        id: `step-${Date.now()}-1`,
        phase: 'prep',
        deviceLabel: '备菜台',
        title: '切配食材',
        detail: '',
        durationSeconds: 180,
        parallelTip: '',
      },
    ],
  };
}

function recipeToFormState(recipe: Recipe): RecipeFormState {
  return {
    id: recipe.id,
    title: recipe.title,
    subtitle: recipe.subtitle,
    category: recipe.category,
    imageKey: recipe.imageKey,
    isFreshRotation: recipe.isFreshRotation,
    isFeaturedTonight: recipe.isFeaturedTonight,
    prepMinutes: String(recipe.prepMinutes),
    cookMinutes: String(recipe.cookMinutes),
    calories: String(recipe.calories),
    proteinGrams: String(recipe.proteinGrams),
    flavorFormula: recipe.flavorFormula,
    sauceDivisionNote: recipe.sauceDivisionNote,
    antiFailRule: recipe.antiFailRule,
    soloPortionNote: recipe.soloPortionNote,
    coreEquipmentIds: [...recipe.coreEquipmentIds],
    requiredIngredients:
      recipe.requiredIngredients.length > 0
        ? recipe.requiredIngredients.map((ing) => ({ ...ing }))
        : [{ name: '', amount: '', inventoryItemId: null, optional: false }],
    steps:
      recipe.steps.length > 0
        ? recipe.steps.map((s) => ({ ...s, parallelTip: s.parallelTip ?? '' }))
        : [
            {
              id: `step-${Date.now()}-1`,
              phase: 'wok',
              deviceLabel: '铁锅',
              title: '主菜烹调',
              detail: '',
              durationSeconds: 300,
              parallelTip: '',
            },
          ],
  };
}

export const RecipeLibraryView: React.FC<RecipeLibraryViewProps> = ({
  recipes,
  inventory,
  equipment,
  onRefresh,
  onCookNow,
  onAskAi,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | MealCategory>('all');
  const [onlyFreshRotation, setOnlyFreshRotation] = useState(false);
  const [onlyReadyNow, setOnlyReadyNow] = useState(false);

  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);
  const [assigningRecipeId, setAssigningRecipeId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<RecipeFormState>(createEmptyRecipeForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const upcomingDays = useMemo(() => getNext7DaysShanghai(), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeRecipes = useMemo(
    () => recipes.filter((r) => !r.isArchived),
    [recipes]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: activeRecipes.length };
    for (const r of activeRecipes) {
      counts[r.category] = (counts[r.category] ?? 0) + 1;
    }
    return counts;
  }, [activeRecipes]);

  const readinessMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateReadiness>>();
    for (const r of activeRecipes) {
      map.set(r.id, evaluateReadiness(r, inventory));
    }
    return map;
  }, [activeRecipes, inventory]);

  const ownedEquipmentIds = useMemo(
    () => new Set(equipment.filter((e) => e.status === 'owned').map((e) => e.id)),
    [equipment]
  );

  const visibleRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeRecipes.filter((r) => {
      if (selectedCategory !== 'all' && r.category !== selectedCategory) return false;
      if (onlyFreshRotation && !r.isFreshRotation) return false;
      if (onlyReadyNow && !readinessMap.get(r.id)?.isReadyNow) return false;
      if (q) {
        const hay = [
          r.title,
          r.subtitle,
          r.flavorFormula,
          r.antiFailRule,
          ...r.requiredIngredients.map((i) => i.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeRecipes, selectedCategory, onlyFreshRotation, onlyReadyNow, searchQuery, readinessMap]);

  const readyCount = useMemo(
    () => activeRecipes.filter((r) => readinessMap.get(r.id)?.isReadyNow).length,
    [activeRecipes, readinessMap]
  );

  const handleAssignToDinner = async (recipe: Recipe, planDate: string, dateLabel: string) => {
    setBusyId(`${recipe.id}-${planDate}`);
    try {
      await apiRequest('/api/meal-plans', {
        method: 'PUT',
        body: JSON.stringify({
          plans: [
            {
              planDate,
              mealType: 'dinner',
              mode: 'cook',
              recipeId: recipe.id,
              focusLabel: recipe.title,
              ricePrepFlag:
                recipe.category === 'rice_bowl'
                  ? 'cook_two_portions'
                  : recipe.category === 'fried_rice'
                    ? 'use_chilled_rice'
                    : 'noodle_or_porridge',
            },
          ],
        }),
      });
      setAssigningRecipeId(null);
      await onRefresh();
      setToast({
        type: 'success',
        text: `已将「${recipe.title}」排入 ${dateLabel} 晚餐`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : '排期保存失败',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRecipe = async (recipe: Recipe) => {
    setBusyId(recipe.id);
    try {
      await apiRequest(`/api/recipes/${encodeURIComponent(recipe.id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      await onRefresh();
      setToast({ type: 'success', text: `已删除食谱「${recipe.title}」` });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : '删除食谱失败',
      });
    } finally {
      setBusyId(null);
    }
  };

  const openCreateModal = () => {
    setForm(createEmptyRecipeForm());
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (recipe: Recipe) => {
    setForm(recipeToFormState(recipe));
    setFormError(null);
    setShowModal(true);
  };

  // Dynamic Ingredients helpers
  const updateIngredient = (idx: number, patch: Partial<RecipeIngredient>) => {
    setForm((prev) => {
      const next = [...prev.requiredIngredients];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, requiredIngredients: next };
    });
  };

  const addIngredientRow = () => {
    setForm((prev) => ({
      ...prev,
      requiredIngredients: [
        ...prev.requiredIngredients,
        { name: '', amount: '', inventoryItemId: null, optional: false },
      ],
    }));
  };

  const removeIngredientRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      requiredIngredients: prev.requiredIngredients.filter((_, i) => i !== idx),
    }));
  };

  // Dynamic Steps helpers
  const updateStep = (idx: number, patch: Partial<CookingStep>) => {
    setForm((prev) => {
      const next = [...prev.steps];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, steps: next };
    });
  };

  const addStepRow = () => {
    setForm((prev) => ({
      ...prev,
      steps: [
        ...prev.steps,
        {
          id: `step-${Date.now()}-${prev.steps.length + 1}`,
          phase: 'wok',
          deviceLabel: '铁锅',
          title: '',
          detail: '',
          durationSeconds: 180,
          parallelTip: '',
        },
      ],
    }));
  };

  const removeStepRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== idx),
    }));
  };

  const moveStepRow = (idx: number, direction: -1 | 1) => {
    setForm((prev) => {
      const target = idx + direction;
      if (target < 0 || target >= prev.steps.length) return prev;
      const next = [...prev.steps];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return { ...prev, steps: next };
    });
  };

  const toggleCoreEquipment = (eqId: string) => {
    setForm((prev) => ({
      ...prev,
      coreEquipmentIds: prev.coreEquipmentIds.includes(eqId)
        ? prev.coreEquipmentIds.filter((id) => id !== eqId)
        : [...prev.coreEquipmentIds, eqId],
    }));
  };

  const handleSubmitRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) {
      setFormError('请填写食谱名称');
      return;
    }

    const cleanedIngredients: RecipeIngredient[] = form.requiredIngredients
      .map((ing) => ({
        inventoryItemId: ing.inventoryItemId || null,
        name: ing.name.trim(),
        amount: ing.amount.trim() || '适量',
        optional: Boolean(ing.optional),
      }))
      .filter((ing) => ing.name.length > 0);

    const cleanedSteps: CookingStep[] = form.steps
      .map((st, idx) => {
        const trimmedTitle = st.title.trim();
        const trimmedDetail = st.detail.trim();
        return {
          id: st.id || `step-${idx + 1}`,
          phase: st.phase,
          deviceLabel: st.deviceLabel.trim() || '铁锅',
          title: trimmedTitle || `步骤 ${idx + 1}`,
          detail: trimmedDetail || trimmedTitle,
          durationSeconds: Math.max(10, Math.round(Number(st.durationSeconds) || 60)),
          ...(st.parallelTip && st.parallelTip.trim()
            ? { parallelTip: st.parallelTip.trim() }
            : {}),
        };
      })
      .filter((st) => st.detail.length > 0);

    if (cleanedSteps.length === 0) {
      setFormError('请至少填写 1 条烹饪步骤');
      return;
    }

    const payload = {
      title,
      subtitle: form.subtitle.trim(),
      category: form.category,
      imageKey: form.imageKey,
      isFreshRotation: form.isFreshRotation,
      isFeaturedTonight: form.isFeaturedTonight,
      prepMinutes: Math.max(0, Math.round(Number(form.prepMinutes) || 0)),
      cookMinutes: Math.max(1, Math.round(Number(form.cookMinutes) || 10)),
      calories: Math.max(0, Math.round(Number(form.calories) || 500)),
      proteinGrams: Math.max(0, Math.round(Number(form.proteinGrams) || 20)),
      coreEquipmentIds: form.coreEquipmentIds,
      requiredIngredients: cleanedIngredients,
      flavorFormula: form.flavorFormula.trim(),
      sauceDivisionNote: form.sauceDivisionNote.trim(),
      antiFailRule: form.antiFailRule.trim(),
      soloPortionNote: form.soloPortionNote.trim(),
      steps: cleanedSteps,
    };

    setSubmitting(true);
    setFormError(null);
    try {
      if (form.id) {
        await apiRequest(`/api/recipes/${encodeURIComponent(form.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setToast({ type: 'success', text: `已更新食谱「${title}」` });
      } else {
        await apiRequest('/api/recipes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setToast({ type: 'success', text: `已新建食谱「${title}」` });
      }
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存食谱失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="recipe-library-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6"
    >
      {/* Header & Top CTAs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-amber-800 tracking-wide mb-1.5">
            一人一菜专属食谱库 · 在库可做实时联动
          </p>
          <h1
            id="recipe-library-heading"
            className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
          >
            食谱库（{activeRecipes.length} 道 · 当前在库可做{' '}
            <span className="text-emerald-700 tabular-nums">{readyCount}</span> 道）
          </h1>
          <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
            支持按在库食材筛选、随时编辑步骤与调味公式，或一键排入未来 7 天晚餐与设为今日实操。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>手动新建食谱</span>
          </button>
          {onAskAi && (
            <button
              type="button"
              onClick={() =>
                onAskAi(
                  '请根据我的口味红黑榜、现有厨具和在库食材，帮我定制或魔改一道 15 分钟一人食新菜，并生成完整步骤保存到食谱库'
                )
              }
              className="px-3.5 py-2.5 text-xs sm:text-sm font-medium text-amber-900 bg-amber-100/90 hover:bg-amber-200/80 border border-amber-200 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>让 AI 定制/魔改新菜</span>
            </button>
          )}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-current opacity-60 hover:opacity-100"
            aria-label="关闭提示"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索菜名、主食材或风味关键词（如：五花肉、虾粉、番茄）"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyFreshRotation}
                onChange={(e) => setOnlyFreshRotation(e.target.checked)}
                className="rounded border-stone-300 text-stone-900"
              />
              <span>仅看换新</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyReadyNow}
                onChange={(e) => setOnlyReadyNow(e.target.checked)}
                className="rounded border-stone-300 text-stone-900"
              />
              <span>仅看在库可做</span>
            </label>
          </div>
        </div>

        {/* Category Tabs */}
        <div
          role="group"
          aria-label="食谱类别筛选"
          className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl overflow-x-auto"
        >
          {CATEGORY_TABS.map((tab) => {
            const count = categoryCounts[tab.id] ?? 0;
            const active = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCategory(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Recipes Grid */}
      {visibleRecipes.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-stone-600">
            当前筛选条件下暂无匹配食谱，可以放宽筛选条件，或让 AI 给你新定制一道。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setOnlyFreshRotation(false);
                setOnlyReadyNow(false);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              重置筛选条件
            </button>
            {onAskAi && (
              <button
                type="button"
                onClick={() =>
                  onAskAi('看看我现在冰箱里有什么在库食材，帮我配一道能直接开火的 15 分钟新菜')
                }
                className="px-4 py-2 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg"
              >
                让 AI 按现有食材出菜
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleRecipes.map((recipe) => {
            const readiness = readinessMap.get(recipe.id) ?? {
              isReadyNow: true,
              missingNames: [],
              requiredDetails: [],
            };
            const isExpanded = expandedRecipeId === recipe.id;
            const isAssigning = assigningRecipeId === recipe.id;
            const isConfirmDelete = confirmDeleteId === recipe.id;
            const imageSrc = RECIPE_IMAGE_MAP[recipe.imageKey] ?? RECIPE_IMAGE_MAP.stir_fry;
            const lastDays = daysSinceDate(recipe.lastCookedAt);

            const missingEquipmentNames = recipe.coreEquipmentIds
              .filter((id) => !ownedEquipmentIds.has(id))
              .map((id) => equipment.find((e) => e.id === id)?.name)
              .filter((n): n is string => Boolean(n));

            return (
              <article
                key={recipe.id}
                className="bg-white border border-stone-200 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* Cover Image */}
                  <div className="relative h-44 sm:h-48 bg-stone-100 overflow-hidden">
                    {!imgErrors[recipe.id] ? (
                      <img
                        src={imageSrc}
                        alt={recipe.title}
                        onError={() =>
                          setImgErrors((prev) => ({ ...prev, [recipe.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-stone-500">
                        <Utensils className="w-6 h-6 mr-2" />
                        <span className="text-sm">{recipe.title}</span>
                      </div>
                    )}

                    {/* Top badges */}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {recipe.rating !== null && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-black/70 text-amber-300 backdrop-blur-xs flex items-center gap-1 tabular-nums">
                            <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                            {recipe.rating.toFixed(1)}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-black/65 text-stone-100 backdrop-blur-xs tabular-nums">
                          {recipe.cookCount > 0 ? `已做 ${recipe.cookCount} 次` : '待首次实操'}
                          {lastDays !== null
                            ? lastDays === 0
                              ? ' · 今天刚做'
                              : ` · 距上次 ${lastDays} 天`
                            : ''}
                        </span>
                      </div>
                    </div>

                    {/* Bottom overlay */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 text-white flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs text-amber-200 flex flex-wrap items-center gap-1.5">
                          <span>{categoryLabel(recipe.category)}</span>
                          {recipe.isFreshRotation && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-300 font-medium">换新不重样</span>
                            </>
                          )}
                        </div>
                        <h2 className="text-lg font-bold tracking-tight truncate">
                          {recipe.title}
                        </h2>
                        {recipe.subtitle && (
                          <p className="text-xs text-stone-200/90 truncate mt-0.5">
                            {recipe.subtitle}
                          </p>
                        )}
                      </div>
                      <span className="text-xs tabular-nums text-stone-100 bg-white/15 px-2 py-1 rounded-lg backdrop-blur-xs flex items-center gap-1 shrink-0">
                        <Clock className="w-3 h-3" />
                        {recipe.prepMinutes + recipe.cookMinutes} 分钟
                      </span>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="p-5 space-y-3">
                    {/* Readiness & Nutrition */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500">
                      {readiness.isReadyNow ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          <Check className="w-3 h-3" />
                          在库可直接做
                        </span>
                      ) : (
                        <span className="font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          缺：{readiness.missingNames.slice(0, 3).join('、')}
                          {readiness.missingNames.length > 3
                            ? ` 等${readiness.missingNames.length}项`
                            : ''}
                        </span>
                      )}
                      <span className="tabular-nums">{recipe.calories} kcal</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">蛋白 {recipe.proteinGrams}g</span>
                      {missingEquipmentNames.length > 0 && (
                        <span className="text-red-700">
                          · 缺厨具：{missingEquipmentNames.join('、')}
                        </span>
                      )}
                    </div>

                    {recipe.flavorFormula && (
                      <div className="text-xs font-medium text-stone-800 bg-stone-50 border border-stone-200/80 rounded-xl p-3 leading-relaxed">
                        <span className="text-stone-500 mr-1">调味公式：</span>
                        {recipe.flavorFormula}
                      </div>
                    )}

                    {recipe.antiFailRule && (
                      <div className="text-xs text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5 flex items-start gap-2 leading-relaxed">
                        <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-800" />
                        <span>{recipe.antiFailRule}</span>
                      </div>
                    )}

                    {recipe.soloPortionNote && (
                      <p className="text-xs text-stone-600 leading-relaxed">
                        {recipe.soloPortionNote}
                      </p>
                    )}

                    {/* Expandable Details */}
                    {isExpanded && (
                      <div className="mt-3 pt-4 border-t border-stone-100 space-y-4">
                        {readiness.requiredDetails.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-bold text-stone-900">所需食材清单</div>
                            <div className="flex flex-wrap gap-1.5">
                              {readiness.requiredDetails.map((item, idx) => (
                                <span
                                  key={`${recipe.id}-ing-${idx}`}
                                  className={`text-[11px] px-2.5 py-1 rounded-lg border ${
                                    item.inStock
                                      ? 'bg-emerald-50/70 text-emerald-900 border-emerald-200'
                                      : item.ingredient.optional
                                        ? 'bg-stone-50 text-stone-500 border-stone-200'
                                        : 'bg-amber-50 text-amber-900 border-amber-200'
                                  }`}
                                >
                                  {item.inStock ? '✓ ' : item.ingredient.optional ? '○ ' : '! '}
                                  {item.ingredient.name}
                                  {item.ingredient.amount ? ` ${item.ingredient.amount}` : ''}
                                  {item.ingredient.optional ? ' (可选)' : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          <div className="text-xs font-bold text-stone-900">
                            完整分步实操（{recipe.steps.length} 步）
                          </div>
                          {recipe.steps.map((st, idx) => (
                            <div
                              key={st.id}
                              className="text-xs text-stone-700 bg-stone-50/80 border border-stone-100 rounded-xl p-3 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-stone-900">
                                  步骤 {String(idx + 1).padStart(2, '0')} · {st.title}
                                  <span className="font-normal text-stone-500 ml-1">
                                    （{st.deviceLabel}）
                                  </span>
                                </span>
                                <span className="text-[11px] text-stone-500 tabular-nums shrink-0">
                                  {Math.max(1, Math.round(st.durationSeconds / 60))} 分钟
                                </span>
                              </div>
                              <p className="leading-relaxed text-stone-600">{st.detail}</p>
                              {st.parallelTip && (
                                <p className="text-[11px] text-amber-800">
                                  并行技巧：{st.parallelTip}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>

                        {recipe.sauceDivisionNote && (
                          <div className="text-xs text-stone-600 bg-amber-50/40 border border-amber-200/60 rounded-xl p-3 leading-relaxed">
                            <strong className="text-amber-900">酱料分工：</strong>
                            {recipe.sauceDivisionNote}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Date Selector for Meal Plan */}
                {isAssigning && (
                  <div className="px-5 py-3 bg-amber-50/70 border-t border-amber-200 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-950">
                        选择要排入的晚餐日期：
                      </span>
                      <button
                        type="button"
                        onClick={() => setAssigningRecipeId(null)}
                        className="text-stone-500 hover:text-stone-800"
                      >
                        取消
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {upcomingDays.map((day) => {
                        const isSavingDay = busyId === `${recipe.id}-${day.date}`;
                        return (
                          <button
                            key={day.date}
                            type="button"
                            disabled={isSavingDay}
                            onClick={() => handleAssignToDinner(recipe, day.date, day.label)}
                            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-stone-900 hover:text-white border border-amber-200 rounded-lg transition-colors tabular-nums"
                          >
                            {isSavingDay ? '保存中...' : day.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Card Footer Actions */}
                <div className="px-5 py-3.5 bg-stone-50/70 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedRecipeId(isExpanded ? null : recipe.id)}
                    className="text-xs font-medium text-stone-700 hover:text-stone-900 flex items-center gap-1 whitespace-nowrap"
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>收起步骤</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        <span>展开步骤</span>
                      </>
                    )}
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onCookNow(recipe.id)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap"
                    >
                      <Flame className="w-3.5 h-3.5 text-amber-300" />
                      <span>设为今日实操</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAssigningRecipeId(isAssigning ? null : recipe.id)
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1 transition-colors whitespace-nowrap ${
                        isAssigning
                          ? 'bg-amber-100 text-amber-950 border-amber-300'
                          : 'bg-white text-stone-800 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>排入晚餐</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(recipe)}
                      aria-label={`编辑 ${recipe.title}`}
                      className="p-1.5 text-stone-600 hover:text-stone-900 hover:bg-stone-200/70 rounded-lg transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {isConfirmDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === recipe.id}
                          onClick={() => handleDeleteRecipe(recipe)}
                          className="px-2 py-1 text-[11px] font-medium bg-red-600 text-white rounded-md hover:bg-red-700"
                        >
                          确认删除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-1.5 py-1 text-[11px] text-stone-500"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(recipe.id)}
                        aria-label={`删除 ${recipe.title}`}
                        className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Recipe Create / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          onClick={() => !submitting && setShowModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recipe-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white border border-stone-200 rounded-2xl shadow-xl p-5 sm:p-6 space-y-6"
          >
            <div className="flex items-center justify-between gap-3 sticky top-0 bg-white pb-3 border-b border-stone-100 z-10">
              <h2 id="recipe-modal-title" className="text-lg font-bold text-stone-900">
                {form.id ? '编辑食谱' : '手动新建食谱'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg"
                aria-label="关闭弹窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRecipe} className="space-y-6">
              {/* Basic Info */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  基础信息
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      菜名 *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="例如：蒜苗五花肉炒豆腐皮盖饭"
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      副标题 / 亮点
                    </label>
                    <input
                      type="text"
                      value={form.subtitle}
                      onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                      placeholder="例如：12 分钟快手干香下饭"
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      分类
                    </label>
                    <select
                      value={form.category}
                      onChange={(e) =>
                        setForm({ ...form, category: e.target.value as MealCategory })
                      }
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    >
                      {CATEGORY_TABS.filter((c) => c.id !== 'all').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      封面配图
                    </label>
                    <select
                      value={form.imageKey}
                      onChange={(e) =>
                        setForm({ ...form, imageKey: e.target.value as RecipeImageKey })
                      }
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    >
                      {IMAGE_KEY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      备菜 (分钟)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.prepMinutes}
                      onChange={(e) => setForm({ ...form, prepMinutes: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      烹饪 (分钟)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={form.cookMinutes}
                      onChange={(e) => setForm({ ...form, cookMinutes: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-center">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      热量 (kcal)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.calories}
                      onChange={(e) => setForm({ ...form, calories: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      蛋白质 (g)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.proteinGrams}
                      onChange={(e) => setForm({ ...form, proteinGrams: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                    />
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center gap-4 pt-4">
                    <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isFreshRotation}
                        onChange={(e) =>
                          setForm({ ...form, isFreshRotation: e.target.checked })
                        }
                        className="rounded border-stone-300 text-stone-900"
                      />
                      <span>标记为「换新不重样」</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isFeaturedTonight}
                        onChange={(e) =>
                          setForm({ ...form, isFeaturedTonight: e.target.checked })
                        }
                        className="rounded border-stone-300 text-stone-900"
                      />
                      <span>常驻推荐</span>
                    </label>
                  </div>
                </div>

                {equipment.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1.5">
                      核心厨具
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {equipment.map((eq) => {
                        const selected = form.coreEquipmentIds.includes(eq.id);
                        return (
                          <button
                            key={eq.id}
                            type="button"
                            onClick={() => toggleCoreEquipment(eq.id)}
                            className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                              selected
                                ? 'bg-stone-900 text-white border-stone-900'
                                : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-400'
                            }`}
                          >
                            {eq.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Flavor & Anti-Fail */}
              <div className="space-y-3 pt-4 border-t border-stone-100">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  风味公式与防翻车提醒
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      核心风味公式 (flavorFormula)
                    </label>
                    <textarea
                      rows={2}
                      value={form.flavorFormula}
                      onChange={(e) => setForm({ ...form, flavorFormula: e.target.value })}
                      placeholder="例如：猪油煸香 + 生抽锅边激香 + 出锅点少许十三香"
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      酱料分工提示 (sauceDivisionNote)
                    </label>
                    <textarea
                      rows={2}
                      value={form.sauceDivisionNote}
                      onChange={(e) =>
                        setForm({ ...form, sauceDivisionNote: e.target.value })
                      }
                      placeholder="例如：出锅后拌半勺家传干果辣椒酱，严禁下热锅炒糊"
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-amber-900 mb-1">
                      防翻车铁律 (antiFailRule)
                    </label>
                    <textarea
                      rows={2}
                      value={form.antiFailRule}
                      onChange={(e) => setForm({ ...form, antiFailRule: e.target.value })}
                      placeholder="例如：蒜末留一半最后关火余温激香，全程不加白糖"
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-amber-50/40 border border-amber-200 rounded-xl focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      一人食分量说明 (soloPortionNote)
                    </label>
                    <textarea
                      rows={2}
                      value={form.soloPortionNote}
                      onChange={(e) => setForm({ ...form, soloPortionNote: e.target.value })}
                      placeholder="例如：五花肉 80g + 鲜面 130g，刚好一顿光盘"
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Ingredients */}
              <div className="space-y-3 pt-4 border-t border-stone-100">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    所需食材清单 ({form.requiredIngredients.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addIngredientRow}
                    className="px-2.5 py-1 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>添加食材</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {form.requiredIngredients.map((ing, idx) => (
                    <div
                      key={`form-ing-${idx}`}
                      className="grid grid-cols-12 gap-2 items-center bg-stone-50 p-2.5 rounded-xl border border-stone-200/70"
                    >
                      <input
                        type="text"
                        value={ing.name}
                        onChange={(e) => updateIngredient(idx, { name: e.target.value })}
                        placeholder="食材名（如：五花肉）"
                        className="col-span-5 sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
                      />
                      <input
                        type="text"
                        value={ing.amount}
                        onChange={(e) => updateIngredient(idx, { amount: e.target.value })}
                        placeholder="用量（如：80g）"
                        className="col-span-4 sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
                      />
                      <select
                        value={ing.inventoryItemId ?? ''}
                        onChange={(e) =>
                          updateIngredient(idx, {
                            inventoryItemId: e.target.value || null,
                          })
                        }
                        className="col-span-12 sm:col-span-3 px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
                      >
                        <option value="">自动按名称匹配库存</option>
                        {inventory.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            关联：{inv.name}
                          </option>
                        ))}
                      </select>
                      <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1.5">
                        <label className="flex items-center gap-1 text-[11px] text-stone-600 cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={Boolean(ing.optional)}
                            onChange={(e) =>
                              updateIngredient(idx, { optional: e.target.checked })
                            }
                            className="rounded border-stone-300"
                          />
                          <span>可选</span>
                        </label>
                        {form.requiredIngredients.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeIngredientRow(idx)}
                            aria-label="删除食材行"
                            className="p-1 text-stone-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dynamic Steps */}
              <div className="space-y-3 pt-4 border-t border-stone-100">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    分步实操流程 ({form.steps.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addStepRow}
                    className="px-2.5 py-1 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>添加步骤</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {form.steps.map((step, idx) => (
                    <div
                      key={step.id}
                      className="bg-stone-50 border border-stone-200/80 rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-stone-800 tabular-nums">
                          步骤 {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveStepRow(idx, -1)}
                            aria-label="上移步骤"
                            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === form.steps.length - 1}
                            onClick={() => moveStepRow(idx, 1)}
                            aria-label="下移步骤"
                            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {form.steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeStepRow(idx)}
                              aria-label="删除步骤"
                              className="p-1 text-stone-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <select
                          value={step.phase}
                          onChange={(e) =>
                            updateStep(idx, {
                              phase: e.target.value as CookingStepPhase,
                            })
                          }
                          className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                        >
                          {STEP_PHASE_OPTIONS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={step.deviceLabel}
                          onChange={(e) =>
                            updateStep(idx, { deviceLabel: e.target.value })
                          }
                          placeholder="厨具（如：铁锅中火）"
                          className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                        />
                        <input
                          type="text"
                          value={step.title}
                          onChange={(e) => updateStep(idx, { title: e.target.value })}
                          placeholder="步骤标题"
                          className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                        />
                        <div className="sm:col-span-2 flex items-center gap-1">
                          <input
                            type="number"
                            min="10"
                            step="10"
                            value={step.durationSeconds}
                            onChange={(e) =>
                              updateStep(idx, {
                                durationSeconds: Number(e.target.value) || 60,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg tabular-nums"
                          />
                          <span className="text-[11px] text-stone-500 shrink-0">秒</span>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={step.detail}
                        onChange={(e) => updateStep(idx, { detail: e.target.value })}
                        placeholder="详细操作说明..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
                      />

                      <input
                        type="text"
                        value={step.parallelTip ?? ''}
                        onChange={(e) =>
                          updateStep(idx, { parallelTip: e.target.value })
                        }
                        placeholder="可选：并行省时小提示（如：趁锅热切小香葱）"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs text-red-600">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-stone-100 sticky bottom-0 bg-white">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-xl"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-50 rounded-xl"
                >
                  {submitting ? '保存中...' : form.id ? '保存修改' : '确认创建'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
