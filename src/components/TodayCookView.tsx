import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  Utensils,
  ShieldAlert,
  Sparkles,
  AlertTriangle,
  Check,
  X,
  Flame,
  CalendarCheck2,
  Loader2,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
} from 'lucide-react';
import type {
  CookingRating,
  EquipmentItem,
  InventoryItem,
  MealPlan,
  Recipe,
} from '../../shared/types';
import {
  ApiError,
  batchPurchaseInventory,
  createCookingLog,
  formatChineseDateLabel,
  getDaysLeftUntilExpiry,
  getShanghaiTodayDate,
} from '../api/client';
import { RECIPE_IMAGE_MAP } from '../utils/recipeImages';

export interface TodayCookViewProps {
  recipes: Recipe[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  mealPlans: MealPlan[];
  selectedRecipeId: string | null;
  onSelectRecipe: (recipeId: string) => void;
  onRefresh: () => Promise<void>;
  onAskAi?: (prompt: string) => void;
  onNavigate?: (view: 'fridge' | 'recipes' | 'plan' | 'memory') => void;
}

function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/（.*?）|\(.*?\)/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function matchInventoryItem(
  ingredientName: string,
  inventoryItemId: string | null | undefined,
  inventory: InventoryItem[]
): InventoryItem | undefined {
  if (inventoryItemId) {
    const exact = inventory.find((item) => item.id === inventoryItemId);
    if (exact) return exact;
  }
  const target = normalizeName(ingredientName);
  if (!target) return undefined;
  return inventory.find((item) => {
    const inv = normalizeName(item.name);
    if (!inv) return false;
    return inv === target || inv.includes(target) || target.includes(inv);
  });
}

function playGentleTimerChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // ignore audio errors if autoplay blocked
  }
}

export const TodayCookView: React.FC<TodayCookViewProps> = ({
  recipes,
  inventory,
  equipment,
  mealPlans,
  selectedRecipeId,
  onSelectRecipe,
  onRefresh,
  onAskAi,
  onNavigate,
}) => {
  const todayStr = useMemo(() => getShanghaiTodayDate(), []);
  const todayLabel = useMemo(() => formatChineseDateLabel(todayStr, todayStr), [todayStr]);

  const activeRecipes = useMemo(
    () => recipes.filter((r) => !r.isArchived),
    [recipes]
  );

  // Today's scheduled dinner plan
  const todayPlan = useMemo(() => {
    const dinner = mealPlans.find(
      (p) => p.planDate === todayStr && p.mealType === 'dinner'
    );
    return dinner ?? mealPlans.find((p) => p.planDate === todayStr) ?? null;
  }, [mealPlans, todayStr]);

  const plannedRecipe = useMemo(() => {
    if (!todayPlan?.recipeId) return null;
    return activeRecipes.find((r) => r.id === todayPlan.recipeId) ?? null;
  }, [todayPlan, activeRecipes]);

  const featuredRecipes = useMemo(() => {
    const featured = activeRecipes.filter((r) => r.isFeaturedTonight);
    const list = featured.length > 0 ? [...featured] : activeRecipes.slice(0, 4);
    if (plannedRecipe && !list.some((r) => r.id === plannedRecipe.id)) {
      list.unshift(plannedRecipe);
    }
    return list;
  }, [activeRecipes, plannedRecipe]);

  const activeRecipe = useMemo(() => {
    if (selectedRecipeId) {
      const found = activeRecipes.find((r) => r.id === selectedRecipeId);
      if (found) return found;
    }
    if (todayPlan?.mode === 'cook' && plannedRecipe) {
      return plannedRecipe;
    }
    return featuredRecipes[0] ?? activeRecipes[0] ?? null;
  }, [selectedRecipeId, activeRecipes, todayPlan, plannedRecipe, featuredRecipes]);

  // Expiring fresh items within 2 days
  const expiringItems = useMemo(() => {
    return inventory
      .filter((item) => item.inStock && item.category === 'fresh')
      .map((item) => ({
        item,
        daysLeft: getDaysLeftUntilExpiry(item.purchasedAt, item.shelfLifeDays, todayStr),
      }))
      .filter(
        (entry): entry is { item: InventoryItem; daysLeft: number } =>
          entry.daysLeft !== null && entry.daysLeft <= 2
      )
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [inventory, todayStr]);

  // Step checklist & countdown timer state
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});
  const [activeTimerStepId, setActiveTimerStepId] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [imgError, setImgError] = useState<boolean>(false);
  const [unlockingIngredients, setUnlockingIngredients] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Check-in modal state
  const [isCheckinOpen, setIsCheckinOpen] = useState<boolean>(false);
  const [checkinRating, setCheckinRating] = useState<CookingRating>('great');
  const [checkinNotes, setCheckinNotes] = useState<string>('');
  const [deductionMap, setDeductionMap] = useState<Record<string, number>>({});
  const [showAllDeductible, setShowAllDeductible] = useState<boolean>(false);
  const [enableIronRule, setEnableIronRule] = useState<boolean>(false);
  const [ironRuleTitle, setIronRuleTitle] = useState<string>('');
  const [ironRuleContent, setIronRuleContent] = useState<string>('');
  const [enableCooldown, setEnableCooldown] = useState<boolean>(false);
  const [cooldownTitle, setCooldownTitle] = useState<string>('');
  const [cooldownDays, setCooldownDays] = useState<number>(14);
  const [checkinSubmitting, setCheckinSubmitting] = useState<boolean>(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);

  useEffect(() => {
    setImgError(false);
    setCompletedSteps({});
    setTimerRunning(false);
    setActiveTimerStepId(null);
    setSecondsLeft(0);
  }, [activeRecipe?.id]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playGentleTimerChime();
          if (activeTimerStepId) {
            setCompletedSteps((old) => ({ ...old, [activeTimerStepId]: true }));
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning, activeTimerStepId]);

  // Ingredient readiness for activeRecipe
  const ingredientChecks = useMemo(() => {
    if (!activeRecipe) return [];
    return activeRecipe.requiredIngredients.map((ing) => {
      const matched = matchInventoryItem(ing.name, ing.inventoryItemId, inventory);
      const inStock = matched ? matched.inStock : false;
      return {
        ingredient: ing,
        matched,
        inStock,
      };
    });
  }, [activeRecipe, inventory]);

  const missingRequiredChecks = useMemo(
    () => ingredientChecks.filter((c) => !c.ingredient.optional && !c.inStock),
    [ingredientChecks]
  );

  const missingInventoryIds = useMemo(
    () =>
      missingRequiredChecks
        .map((c) => c.matched?.id)
        .filter((id): id is string => Boolean(id)),
    [missingRequiredChecks]
  );

  // Deductible items for check-in modal (in-stock fresh or portion-managed items)
  const deductibleInventory = useMemo(() => {
    return inventory.filter(
      (item) =>
        item.inStock && (item.category === 'fresh' || item.manageMode === 'portion')
    );
  }, [inventory]);

  const suggestedDeductionIds = useMemo(() => {
    if (!activeRecipe) return new Set<string>();
    const ids = new Set<string>();
    for (const ing of activeRecipe.requiredIngredients) {
      const matched = matchInventoryItem(ing.name, ing.inventoryItemId, deductibleInventory);
      if (matched) ids.add(matched.id);
    }
    for (const addId of activeRecipe.requiredAdditionIds || []) {
      if (deductibleInventory.some((item) => item.id === addId)) {
        ids.add(addId);
      }
    }
    return ids;
  }, [activeRecipe, deductibleInventory]);

  const openCheckinModal = () => {
    if (!activeRecipe) return;
    const initialDeductions: Record<string, number> = {};
    suggestedDeductionIds.forEach((id) => {
      initialDeductions[id] = 1;
    });
    setDeductionMap(initialDeductions);
    setCheckinRating('great');
    setCheckinNotes('');
    setShowAllDeductible(false);
    setEnableIronRule(false);
    setIronRuleTitle(`${activeRecipe.title} · 复盘要点`);
    setIronRuleContent('');
    setEnableCooldown(false);
    setCooldownTitle(activeRecipe.title);
    setCooldownDays(14);
    setCheckinError(null);
    setIsCheckinOpen(true);
  };

  const toggleDeduction = (itemId: string) => {
    setDeductionMap((prev) => {
      if (prev[itemId]) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return { ...prev, [itemId]: 1 };
    });
  };

  const adjustDeductionQty = (itemId: string, delta: number) => {
    setDeductionMap((prev) => {
      const current = prev[itemId] ?? 1;
      const nextVal = Math.max(0.5, Number((current + delta).toFixed(1)));
      return { ...prev, [itemId]: nextVal };
    });
  };

  const handleSubmitCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecipe) return;

    if (enableIronRule && (!ironRuleTitle.trim() || !ironRuleContent.trim())) {
      setCheckinError('开启防翻车铁律时，请填写标题和具体要点');
      return;
    }

    setCheckinSubmitting(true);
    setCheckinError(null);

    try {
      const deductions = Object.entries(deductionMap)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, deltaQuantity]) => ({
          itemId,
          deltaQuantity,
        }));

      await createCookingLog({
        recipeId: activeRecipe.id,
        cookedDate: todayStr,
        mealPlanId:
          todayPlan && todayPlan.recipeId === activeRecipe.id ? todayPlan.id : undefined,
        rating: checkinRating,
        notes: checkinNotes.trim() || undefined,
        deductions: deductions.length > 0 ? deductions : undefined,
        addIronRule: enableIronRule
          ? { title: ironRuleTitle.trim(), content: ironRuleContent.trim() }
          : undefined,
        addCooldown: enableCooldown
          ? { title: cooldownTitle.trim() || activeRecipe.title, days: cooldownDays }
          : undefined,
      });

      setIsCheckinOpen(false);
      setCompletedSteps({});
      setToastMessage(`已打卡「${activeRecipe.title}」，库存与记录已同步更新`);
      await onRefresh();
    } catch (err) {
      setCheckinError(
        err instanceof ApiError ? err.message : '提交打卡失败，请重试'
      );
    } finally {
      setCheckinSubmitting(false);
    }
  };

  const handleQuickUnlockMissing = async () => {
    if (missingInventoryIds.length === 0) return;
    setUnlockingIngredients(true);
    try {
      await batchPurchaseInventory(missingInventoryIds);
      setToastMessage('已将本菜缺口食材标记为已买入库');
      await onRefresh();
    } catch (err) {
      setToastMessage(err instanceof ApiError ? err.message : '标记入库失败');
    } finally {
      setUnlockingIngredients(false);
    }
  };

  const toggleStep = (stepId: string) => {
    setCompletedSteps((prev) => ({
      ...prev,
      [stepId]: !prev[stepId],
    }));
  };

  const startStepTimer = (stepId: string, durationSeconds: number) => {
    setActiveTimerStepId(stepId);
    setSecondsLeft(Math.max(5, durationSeconds));
    setTimerRunning(true);
  };

  const resetTimer = () => {
    setTimerRunning(false);
    setActiveTimerStepId(null);
    setSecondsLeft(0);
  };

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  if (!activeRecipe) {
    return (
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center">
          <Utensils className="w-8 h-8 text-amber-700 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-stone-900">食谱库暂时为空</h2>
          <p className="text-sm text-stone-500 mt-1.5">
            你可以前往食谱库新建第一道菜，或者让 AI 厨房管家帮你定制今晚一人一菜。
          </p>
          {onAskAi && (
            <button
              type="button"
              onClick={() => onAskAi('帮我根据我的冰箱库存和红黑榜，推荐并新建一道今晚的一人一菜食谱')}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-xl inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>让 AI 推荐今晚一菜</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  const completedCount = activeRecipe.steps.filter((s) => completedSteps[s.id]).length;
  const totalSteps = activeRecipe.steps.length;
  const progressPercent = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;
  const allStepsDone = totalSteps > 0 && completedCount === totalSteps;
  const imageSrc = RECIPE_IMAGE_MAP[activeRecipe.imageKey] ?? RECIPE_IMAGE_MAP.stir_fry;
  const activeStepObj = activeRecipe.steps.find((s) => s.id === activeTimerStepId);

  const equipmentNames = (activeRecipe.coreEquipmentIds || [])
    .map((id) => equipment.find((e) => e.id === id)?.name)
    .filter((name): name is string => Boolean(name));

  return (
    <section
      id="today-dinner"
      aria-labelledby="today-cook-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-10"
    >
      {/* Toast feedback */}
      {toastMessage && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expiring Fridge Items Alert Banner */}
      {expiringItems.length > 0 && (
        <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <span className="font-bold text-amber-950">冰箱临期提醒：</span>
              <span className="text-amber-900">
                {expiringItems
                  .map(({ item, daysLeft }) => {
                    const shortName = item.name.split('（')[0];
                    if (daysLeft < 0) return `${shortName}（已超期 ${Math.abs(daysLeft)} 天）`;
                    if (daysLeft === 0) return `${shortName}（今天到期）`;
                    return `${shortName}（剩 ${daysLeft} 天）`;
                  })
                  .join('、')}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onAskAi && (
              <button
                type="button"
                onClick={() => {
                  const names = expiringItems
                    .map(({ item }) => item.name.split('（')[0])
                    .join('、');
                  onAskAi(
                    `冰箱里有临期食材：${names}。请结合我的红黑榜和现有厨具，优先消耗这些临期食材，给我推荐今晚的一人一菜方案！`
                  );
                }}
                className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-200/80 hover:bg-amber-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>让 AI 清冰箱配菜</span>
              </button>
            )}
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('fridge')}
                className="px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:underline whitespace-nowrap cursor-pointer"
              >
                查看冰箱
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Editorial Header & Today Schedule Status */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-900 text-stone-50 text-[11px] font-medium">
              <CalendarCheck2 className="w-3 h-3 text-amber-300" />
              <span>{todayLabel.full}</span>
            </span>
            {todayPlan?.mode === 'cook' && plannedRecipe && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium ${
                  todayPlan.completed
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {todayPlan.completed
                  ? `今日排期已完成 · ${plannedRecipe.title}`
                  : `今日已排：${plannedRecipe.title}`}
              </span>
            )}
            {todayPlan && todayPlan.mode !== 'cook' && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-stone-200/80 text-stone-700 text-[11px] font-medium">
                今日排期：{todayPlan.mode === 'eat_out' ? '外食放松' : '跳过做饭'}（仍可随时开火）
              </span>
            )}
          </div>

          <h1
            id="today-cook-heading"
            className="text-2xl sm:text-3xl lg:text-4xl font-bold text-stone-900 tracking-tight leading-snug"
          >
            今日实操台 · {activeRecipe.title}
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 mt-1.5">
            {activeRecipe.subtitle}
            {todayPlan?.prepChainNote && todayPlan.recipeId === activeRecipe.id && (
              <span className="text-amber-800 ml-2">
                · 排期提醒：{todayPlan.prepChainNote}
              </span>
            )}
          </p>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onAskAi && (
            <button
              type="button"
              onClick={() =>
                onAskAi(
                  `今晚打算做「${activeRecipe.title}」，帮我看看要不要换一道，或者根据我现在的冰箱库存和口味微调一下做法？`
                )
              }
              className="px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-200 hover:border-amber-600 hover:text-amber-900 rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-700" />
              <span>问 AI 换一道/怎么改</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCheckinModal}
            className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              allStepsDone
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm'
                : 'bg-stone-900 hover:bg-stone-800 text-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>做完打卡</span>
          </button>
        </div>
      </div>

      {/* Quick Recipe Switcher Bar: Featured Tabs + All Recipes Select */}
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="主推菜谱快速切换"
          className="flex items-center gap-1.5 p-1.5 bg-stone-200/75 rounded-xl overflow-x-auto max-w-full"
        >
          {featuredRecipes.map((recipe) => {
            const isSelected = recipe.id === activeRecipe.id;
            const isPlannedToday = todayPlan?.recipeId === recipe.id && todayPlan.mode === 'cook';
            return (
              <button
                key={recipe.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onSelectRecipe(recipe.id)}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-stone-900 text-stone-50 shadow-xs'
                    : 'text-stone-700 hover:text-stone-900 hover:bg-stone-100'
                }`}
              >
                {isPlannedToday && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSelected ? 'bg-amber-400' : 'bg-amber-700'
                    }`}
                  />
                )}
                <span>{recipe.title}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 min-w-0 max-w-full shrink-0">
          <label htmlFor="all-recipes-select" className="text-xs text-stone-500 whitespace-nowrap shrink-0">
            切换全部菜谱
          </label>
          <select
            id="all-recipes-select"
            value={activeRecipe.id}
            onChange={(e) => onSelectRecipe(e.target.value)}
            className="min-w-0 flex-1 md:flex-initial md:max-w-[240px] text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-xl pl-3 pr-8 py-2 focus:outline-none focus:border-amber-700 truncate"
          >
            {activeRecipes.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {recipe.title}（{recipe.prepMinutes + recipe.cookMinutes}分钟）
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Visual Card, Formula, Ingredients, Anti-Fail Rule */}
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <div className="relative h-52 sm:h-64 w-full bg-stone-100 overflow-hidden">
            {!imgError ? (
              <img
                src={imageSrc}
                alt={activeRecipe.title}
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100 text-stone-500 p-6 text-center">
                <Utensils className="w-8 h-8 mb-2 text-amber-700" />
                <span className="text-sm font-medium">{activeRecipe.title}</span>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 sm:p-5 text-white">
              <div className="flex items-center gap-2 text-[11px] text-amber-200 mb-1 tabular-nums">
                <span>备菜 {activeRecipe.prepMinutes}m</span>
                <span>·</span>
                <span>下锅 {activeRecipe.cookMinutes}m</span>
                <span>·</span>
                <span>{activeRecipe.calories} kcal</span>
                <span>·</span>
                <span>蛋白 {activeRecipe.proteinGrams}g</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                {activeRecipe.title}
              </h2>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Flavor Formula */}
            <div>
              <div className="text-xs font-semibold text-stone-500 mb-1.5">
                克制精准味型公式
              </div>
              <p className="text-sm text-stone-800 font-medium bg-amber-50/75 border border-amber-200/80 rounded-xl p-3.5 leading-relaxed">
                {activeRecipe.flavorFormula}
              </p>
            </div>

            {/* Required Ingredients Checklist Preview */}
            {ingredientChecks.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-stone-500">
                    本菜食材备料对照
                  </span>
                  {missingRequiredChecks.length === 0 ? (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      在库齐全 · 可直接开火
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-amber-800">
                      缺 {missingRequiredChecks.length} 项必需食材
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ingredientChecks.map(({ ingredient, inStock }, idx) => (
                    <div
                      key={`${ingredient.name}-${idx}`}
                      title={`${ingredient.name}：${ingredient.amount}`}
                      className={`min-w-0 overflow-hidden flex flex-col gap-0.5 px-2.5 py-2 rounded-lg border text-xs ${
                        inStock
                          ? 'bg-emerald-50/50 border-emerald-200/70 text-stone-800'
                          : ingredient.optional
                          ? 'bg-stone-50 border-stone-200 text-stone-500'
                          : 'bg-amber-50/70 border-amber-200 text-amber-950'
                      }`}
                    >
                      <span className="block truncate font-medium leading-snug">
                        {inStock ? '✓ ' : ingredient.optional ? '○ ' : '• '}
                        {ingredient.name}
                      </span>
                      <span className="block truncate text-[11px] text-stone-500 leading-snug">
                        {ingredient.amount}
                      </span>
                    </div>
                  ))}
                </div>

                {missingInventoryIds.length > 0 && (
                  <button
                    type="button"
                    disabled={unlockingIngredients}
                    onClick={handleQuickUnlockMissing}
                    className="mt-2.5 w-full py-2 px-3 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {unlockingIngredients ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShoppingBag className="w-3.5 h-3.5" />
                    )}
                    <span>
                      一键标记缺口食材已买（{missingInventoryIds.length}项）
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Sauce Division Note */}
            {activeRecipe.sauceDivisionNote && (
              <div>
                <div className="text-xs font-semibold text-stone-500 mb-1">
                  酱料精准分工提示
                </div>
                <p className="text-xs text-stone-700 leading-relaxed">
                  {activeRecipe.sauceDivisionNote}
                </p>
              </div>
            )}

            {/* Anti-Fail Rule */}
            {activeRecipe.antiFailRule && (
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-1">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>本菜必守防翻车铁律</span>
                </div>
                <p className="text-xs text-stone-700 leading-relaxed">
                  {activeRecipe.antiFailRule}
                </p>
              </div>
            )}

            {/* Equipment & Stats Footer */}
            <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
              {equipmentNames.length > 0 && (
                <span>厨具：{equipmentNames.join(' · ')}</span>
              )}
              <span className="tabular-nums">
                累计做过 {activeRecipe.cookCount} 次
                {activeRecipe.lastCookedAt ? ` · 上次 ${activeRecipe.lastCookedAt.slice(0, 10)}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Right 7 Cols: Interactive Cooking Steps & Countdown Timer */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-4 sm:p-6 flex flex-col">
          {/* Header + Progress Bar */}
          <div className="pb-4 mb-4 border-b border-stone-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-stone-900 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-700" />
                  <span>跟做实操流程 & 火候倒计时</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  单手点击打勾或启动步进计时，做完直接点右下角打卡扣库存
                </p>
              </div>

              <div className="text-xs text-stone-600">
                进度{' '}
                <strong
                  data-testid="cooking-progress-pct"
                  className="tabular-nums text-stone-900 font-semibold"
                >
                  {progressPercent}%
                </strong>{' '}
                (<span className="tabular-nums">{completedCount}</span>/
                <span className="tabular-nums">{totalSteps}</span>)
              </div>
            </div>

            {/* Thin progress track */}
            <div className="mt-3 h-1.5 w-full bg-stone-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Active Timer Strip */}
            {activeTimerStepId !== null && (
              <div
                data-testid="active-cooking-timer"
                className="mt-3.5 flex flex-wrap items-center justify-between gap-3 bg-stone-900 text-white px-4 py-2.5 rounded-xl"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock
                    className={`w-4 h-4 text-amber-400 shrink-0 ${
                      timerRunning ? 'animate-pulse' : ''
                    }`}
                  />
                  <span className="text-base font-bold tabular-nums tracking-wider">
                    {formatTime(secondsLeft)}
                  </span>
                  {activeStepObj && (
                    <span className="text-xs text-stone-300 truncate">
                      {activeStepObj.title}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSecondsLeft((s) => s + 30)}
                    className="text-xs px-2 py-1 bg-stone-800 hover:bg-stone-700 rounded-lg text-stone-200 tabular-nums cursor-pointer"
                  >
                    +30s
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="text-xs px-2.5 py-1 bg-amber-600 hover:bg-amber-500 rounded-lg text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {timerRunning ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>暂停</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>继续</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="重置计时器"
                    onClick={resetTimer}
                    className="p-1.5 text-stone-300 hover:text-white rounded-lg hover:bg-stone-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Steps List */}
          <ol className="space-y-3">
            {activeRecipe.steps.map((step, index) => {
              const isDone = !!completedSteps[step.id];
              const isTimingThis = activeTimerStepId === step.id;
              return (
                <li
                  key={step.id}
                  className={`p-3.5 sm:p-4 rounded-xl border transition-colors ${
                    isDone
                      ? 'bg-stone-50 border-stone-200 text-stone-500'
                      : isTimingThis
                      ? 'bg-amber-50/50 border-amber-400 shadow-2xs'
                      : 'bg-white border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        aria-label={`标记步骤${index + 1}：${step.title}为${
                          isDone ? '未完成' : '已完成'
                        }`}
                        className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
                          isDone
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'border-stone-300 hover:border-stone-500 bg-white text-transparent'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 mb-1">
                          <span className="font-semibold text-stone-700 tabular-nums">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-800 font-medium">
                            {step.deviceLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {step.durationSeconds >= 60
                              ? `约 ${Math.ceil(step.durationSeconds / 60)} 分钟`
                              : `${step.durationSeconds} 秒`}
                          </span>
                        </div>

                        <h4
                          className={`text-sm font-semibold leading-snug ${
                            isDone ? 'line-through text-stone-400' : 'text-stone-900'
                          }`}
                        >
                          {step.title}
                        </h4>
                        <p className="text-xs sm:text-sm text-stone-600 mt-1 leading-relaxed">
                          {step.detail}
                        </p>
                        {step.parallelTip && (
                          <p className="text-xs text-amber-800 mt-2 bg-amber-50/70 px-2.5 py-1.5 rounded-lg border border-amber-100">
                            顺手并行：{step.parallelTip}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => startStepTimer(step.id, step.durationSeconds)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isTimingThis
                          ? 'bg-amber-700 text-white'
                          : 'text-stone-700 bg-stone-100 hover:bg-stone-200'
                      }`}
                    >
                      <Play className="w-3 h-3" />
                      <span className="tabular-nums">
                        {step.durationSeconds >= 60
                          ? `${Math.floor(step.durationSeconds / 60)}m${
                              step.durationSeconds % 60 > 0
                                ? `${step.durationSeconds % 60}s`
                                : ''
                            }`
                          : `${step.durationSeconds}s`}
                      </span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>

          {/* Bottom Solo Portion Note & Quick Check-in Trigger */}
          <div className="mt-5 pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-stone-600 leading-relaxed">
              <strong className="text-stone-900">一人一菜说明：</strong>
              {activeRecipe.soloPortionNote}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCompletedSteps({})}
                  className="text-xs text-stone-500 hover:text-stone-900 underline whitespace-nowrap cursor-pointer"
                >
                  重置勾选
                </button>
              )}
              <button
                type="button"
                onClick={openCheckinModal}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>做完打卡扣库存</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Check-in Modal ("做完打卡") */}
      {isCheckinOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkin-modal-title"
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-white border border-stone-200 rounded-t-3xl sm:rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 sm:px-6 py-4 border-b border-stone-200 flex items-center justify-between">
              <div>
                <h2
                  id="checkin-modal-title"
                  className="text-lg font-bold text-stone-900"
                >
                  做完打卡 · {activeRecipe.title}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  记录本次手感、自动扣减消耗食材，并同步更新排期与记忆
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭打卡弹窗"
                onClick={() => setIsCheckinOpen(false)}
                className="p-2 text-stone-400 hover:text-stone-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitCheckin} className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-5">
              {/* Rating Picker */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-2">
                  这次吃起来怎么样？
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        value: 'great',
                        label: '封神常驻',
                        desc: '闭眼复做',
                        activeCls: 'bg-emerald-50 border-emerald-600 text-emerald-900',
                      },
                      {
                        value: 'ok',
                        label: '还可以',
                        desc: '家常稳妥',
                        activeCls: 'bg-amber-50 border-amber-600 text-amber-900',
                      },
                      {
                        value: 'fail',
                        label: '翻车了',
                        desc: '记条避坑',
                        activeCls: 'bg-rose-50 border-rose-600 text-rose-900',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = checkinRating === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setCheckinRating(opt.value)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? opt.activeCls
                            : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300'
                        }`}
                      >
                        <div className="text-sm font-bold">{opt.label}</div>
                        <div className="text-[11px] opacity-75 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-Sentence Note */}
              <div>
                <label
                  htmlFor="checkin-note"
                  className="block text-xs font-semibold text-stone-700 mb-1.5"
                >
                  一句话复盘笔记（可选）
                </label>
                <input
                  id="checkin-note"
                  type="text"
                  value={checkinNotes}
                  onChange={(e) => setCheckinNotes(e.target.value)}
                  placeholder="例如：今天葱蒜爆了8秒刚刚好，盐可以再少1/4小勺"
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:bg-white focus:border-amber-700"
                />
              </div>

              {/* Inventory Deductions */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-stone-700">
                    同步扣减在库生鲜 / 按份食材
                  </span>
                  <span className="text-[11px] text-stone-500">
                    已选 {Object.keys(deductionMap).length} 项
                  </span>
                </div>

                {deductibleInventory.length === 0 ? (
                  <p className="text-xs text-stone-500 bg-stone-50 rounded-xl p-3 border border-stone-200">
                    当前暂无在库的按份/生鲜食材可扣减。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {deductibleInventory
                      .filter(
                        (item) =>
                          showAllDeductible ||
                          suggestedDeductionIds.has(item.id) ||
                          Boolean(deductionMap[item.id])
                      )
                      .map((item) => {
                        const checked = Boolean(deductionMap[item.id]);
                        const qty = deductionMap[item.id] ?? 1;
                        return (
                          <div
                            key={item.id}
                            className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-colors ${
                              checked
                                ? 'bg-amber-50/70 border-amber-300'
                                : 'bg-stone-50/60 border-stone-200'
                            }`}
                          >
                            <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDeduction(item.id)}
                                className="w-4 h-4 accent-stone-900 rounded"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-stone-900 truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-stone-500 tabular-nums">
                                  当前库存：
                                  {item.quantity !== null
                                    ? `${item.quantity} ${item.unit || '份'}`
                                    : '在库'}
                                </div>
                              </div>
                            </label>

                            {checked && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label="减少扣减份数"
                                  onClick={() => adjustDeductionQty(item.id, -0.5)}
                                  className="w-6 h-6 rounded-md bg-white border border-stone-300 flex items-center justify-center text-stone-700 hover:bg-stone-100 cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="text-xs font-semibold text-amber-900 px-1.5 tabular-nums">
                                  -{qty}
                                  {item.unit || '份'}
                                </span>
                                <button
                                  type="button"
                                  aria-label="增加扣减份数"
                                  onClick={() => adjustDeductionQty(item.id, 0.5)}
                                  className="w-6 h-6 rounded-md bg-white border border-stone-300 flex items-center justify-center text-stone-700 hover:bg-stone-100 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                    {deductibleInventory.length > suggestedDeductionIds.size && (
                      <button
                        type="button"
                        onClick={() => setShowAllDeductible((v) => !v)}
                        className="text-xs text-stone-600 hover:text-stone-900 inline-flex items-center gap-1 pt-1 cursor-pointer"
                      >
                        {showAllDeductible ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>收起其他在库食材</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>
                              展开其余 {deductibleInventory.length - suggestedDeductionIds.size}{' '}
                              项在库生鲜/主食
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Optional Memory Writes */}
              <div className="space-y-3 pt-2 border-t border-stone-100">
                <label className="flex items-center gap-2.5 text-xs font-medium text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableIronRule}
                    onChange={(e) => setEnableIronRule(e.target.checked)}
                    className="w-4 h-4 accent-stone-900 rounded"
                  />
                  <span>顺手写入一条新的「防翻车铁律」（下次 AI 必遵守）</span>
                </label>

                {enableIronRule && (
                  <div className="pl-6 space-y-2">
                    <input
                      type="text"
                      value={ironRuleTitle}
                      onChange={(e) => setIronRuleTitle(e.target.value)}
                      placeholder="铁律标题"
                      className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
                    />
                    <textarea
                      rows={2}
                      value={ironRuleContent}
                      onChange={(e) => setIronRuleContent(e.target.value)}
                      placeholder="具体操作铁律，例如：老豆腐煎前必须厨房纸压干水分，每面中火煎满3分钟不动锅"
                      className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2.5 text-xs font-medium text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableCooldown}
                    onChange={(e) => setEnableCooldown(e.target.checked)}
                    className="w-4 h-4 accent-stone-900 rounded"
                  />
                  <span>近期吃够了，把这道菜加入「吃腻冷却名单」</span>
                </label>

                {enableCooldown && (
                  <div className="pl-6 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={cooldownTitle}
                      onChange={(e) => setCooldownTitle(e.target.value)}
                      className="flex-1 min-w-[140px] px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
                    />
                    <select
                      value={cooldownDays}
                      onChange={(e) => setCooldownDays(Number(e.target.value))}
                      className="px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-amber-700"
                    >
                      <option value={7}>冷却 7 天</option>
                      <option value={14}>冷却 14 天</option>
                      <option value={21}>冷却 21 天</option>
                      <option value={30}>冷却 30 天</option>
                    </select>
                  </div>
                )}
              </div>

              {checkinError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {checkinError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCheckinOpen(false)}
                  className="px-4 py-2.5 text-xs font-medium text-stone-600 hover:text-stone-900 rounded-xl cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={checkinSubmitting}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-60 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {checkinSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>正在保存打卡...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>确认完成打卡</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
