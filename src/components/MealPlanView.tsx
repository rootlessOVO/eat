import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Sparkles,
  ShoppingBasket,
  ChefHat,
  Utensils,
  SkipForward,
  Loader2,
  Flame,
  Plus,
} from 'lucide-react';
import type {
  InventoryItem,
  MealPlan,
  MealPlanMode,
  Recipe,
  RicePrepFlag,
} from '../../shared/types';
import {
  ApiError,
  addDaysToDateStr,
  formatChineseDateLabel,
  getShanghaiTodayDate,
  updateInventoryItem,
  upsertMealPlan,
} from '../api/client';

export interface MealPlanViewProps {
  mealPlans: MealPlan[];
  recipes: Recipe[];
  inventory: InventoryItem[];
  onRefresh: () => Promise<void>;
  onCookNow: (recipeId: string) => void;
  onAskAi?: (prompt: string) => void;
  onOpenFridge?: () => void;
}

const RICE_PREP_LABELS: Record<RicePrepFlag, string> = {
  cook_two_portions: '焖2份饭（留1份明天炒饭）',
  use_chilled_rice: '用昨日冷藏隔夜饭',
  noodle_or_porridge: '面条 / 粥 / 无需焖饭',
};

function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/（.*?）|\(.*?\)/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function matchInventory(
  ingredientName: string,
  inventoryItemId: string | null | undefined,
  inventory: InventoryItem[]
): InventoryItem | undefined {
  if (inventoryItemId) {
    const exact = inventory.find((i) => i.id === inventoryItemId);
    if (exact) return exact;
  }
  const target = normalizeName(ingredientName);
  if (!target) return undefined;
  return inventory.find((i) => {
    const inv = normalizeName(i.name);
    if (!inv) return false;
    return inv === target || inv.includes(target) || target.includes(inv);
  });
}

export const MealPlanView: React.FC<MealPlanViewProps> = ({
  mealPlans,
  recipes,
  inventory,
  onRefresh,
  onCookNow,
  onAskAi,
  onOpenFridge,
}) => {
  const todayStr = useMemo(() => getShanghaiTodayDate(), []);
  const rollingDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysToDateStr(todayStr, i)),
    [todayStr]
  );

  const activeRecipes = useMemo(
    () => recipes.filter((r) => !r.isArchived),
    [recipes]
  );

  const [savingDates, setSavingDates] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [addingMissingToList, setAddingMissingToList] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const dayEntries = useMemo(() => {
    return rollingDates.map((dateStr) => {
      const plan =
        mealPlans.find((p) => p.planDate === dateStr && p.mealType === 'dinner') ??
        mealPlans.find((p) => p.planDate === dateStr) ??
        null;
      const mode: MealPlanMode = plan?.mode ?? 'cook';
      const recipe = plan?.recipeId
        ? activeRecipes.find((r) => r.id === plan.recipeId) ?? null
        : null;
      const ricePrepFlag: RicePrepFlag = plan?.ricePrepFlag ?? 'noodle_or_porridge';
      const prepChainNote = plan?.prepChainNote ?? '';
      const completed = Boolean(plan?.completed);
      const label = formatChineseDateLabel(dateStr, todayStr);

      return {
        dateStr,
        label,
        plan,
        mode,
        recipe,
        ricePrepFlag,
        prepChainNote,
        completed,
      };
    });
  }, [rollingDates, mealPlans, activeRecipes, todayStr]);

  // Weekly ingredient shortage summary across upcoming cook days
  const weeklySummary = useMemo(() => {
    const cookDays = dayEntries.filter((d) => d.mode === 'cook' && d.recipe && !d.completed);
    const missingMap = new Map<
      string,
      {
        name: string;
        inventoryItem?: InventoryItem;
        usedBy: Set<string>;
      }
    >();

    for (const day of cookDays) {
      if (!day.recipe) continue;
      for (const ing of day.recipe.requiredIngredients) {
        if (ing.optional) continue;
        const matched = matchInventory(ing.name, ing.inventoryItemId, inventory);
        if (matched && matched.inStock) continue;

        const key = matched ? matched.id : normalizeName(ing.name) || ing.name;
        const existing = missingMap.get(key);
        if (existing) {
          existing.usedBy.add(day.recipe.title);
        } else {
          missingMap.set(key, {
            name: matched ? matched.name.split('（')[0] : ing.name,
            inventoryItem: matched,
            usedBy: new Set([day.recipe.title]),
          });
        }
      }
    }

    const missingList = Array.from(missingMap.values());
    const unqueuedInventoryIds = missingList
      .map((m) => m.inventoryItem)
      .filter((item): item is InventoryItem => Boolean(item && !item.onShoppingList))
      .map((item) => item.id);

    const shoppingCount = inventory.filter((i) => i.onShoppingList).length;

    return {
      cookDaysCount: dayEntries.filter((d) => d.mode === 'cook' && d.recipe).length,
      completedCount: dayEntries.filter((d) => d.completed).length,
      missingList,
      unqueuedInventoryIds,
      shoppingCount,
    };
  }, [dayEntries, inventory]);

  const showTempFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3000);
  };

  const persistDayPlan = async (
    dateStr: string,
    patch: {
      mode?: MealPlanMode;
      recipeId?: string | null;
      ricePrepFlag?: RicePrepFlag;
      prepChainNote?: string;
      focusLabel?: string;
      completed?: boolean;
    }
  ) => {
    const current = dayEntries.find((d) => d.dateStr === dateStr);
    if (!current) return;

    const nextMode = patch.mode ?? current.mode;
    const nextRecipeId =
      patch.recipeId !== undefined
        ? patch.recipeId
        : nextMode === 'cook'
        ? current.plan?.recipeId ?? activeRecipes[0]?.id ?? null
        : null;

    setSavingDates((prev) => ({ ...prev, [dateStr]: true }));
    try {
      await upsertMealPlan({
        planDate: dateStr,
        mealType: current.plan?.mealType ?? 'dinner',
        mode: nextMode,
        recipeId: nextMode === 'cook' ? nextRecipeId : null,
        ricePrepFlag: patch.ricePrepFlag ?? current.ricePrepFlag,
        prepChainNote: patch.prepChainNote ?? current.prepChainNote,
        focusLabel:
          patch.focusLabel ??
          current.plan?.focusLabel ??
          (nextMode === 'eat_out'
            ? '外食换口味'
            : nextMode === 'skip'
            ? '今晚不开火'
            : '下班一人一菜'),
        completed: patch.completed ?? current.completed,
      });
      await onRefresh();
    } catch (err) {
      showTempFeedback(
        'err',
        err instanceof ApiError ? err.message : '保存排期失败，请稍后重试'
      );
    } finally {
      setSavingDates((prev) => ({ ...prev, [dateStr]: false }));
    }
  };

  const handleAddMissingToShoppingList = async () => {
    if (weeklySummary.unqueuedInventoryIds.length === 0) return;
    setAddingMissingToList(true);
    try {
      await Promise.all(
        weeklySummary.unqueuedInventoryIds.map((id) =>
          updateInventoryItem(id, { onShoppingList: true })
        )
      );
      showTempFeedback(
        'ok',
        `已将 ${weeklySummary.unqueuedInventoryIds.length} 项缺口食材加入待买清单`
      );
      await onRefresh();
    } catch (err) {
      showTempFeedback(
        'err',
        err instanceof ApiError ? err.message : '加入待买清单失败'
      );
    } finally {
      setAddingMissingToList(false);
    }
  };

  return (
    <section
      id="meal-plan"
      aria-labelledby="meal-plan-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-10"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 mb-1.5">
            <CalendarDays className="w-3.5 h-3.5" />
            <span>未来 7 天滚动晚餐排期（北京时间）</span>
          </div>
          <h1
            id="meal-plan-heading"
            className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
          >
            饮食排期表 · 自己做 / 外食 / 留饭衔接
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 mt-1.5 leading-relaxed">
            围绕「下班一人一菜」节奏随时调整每天安排：支持一键切换自己做、外食或跳过，顺手备注焖 2 份饭与次日炒饭衔接，所有修改实时同步至云端。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onAskAi && (
            <button
              type="button"
              onClick={() =>
                onAskAi(
                  `请从今天（${todayStr}）开始，帮我规划未来 5 天不重样的「一人一菜」晚餐排期：优先消耗冰箱临期食材、遵守我的红黑榜和吃腻冷却名单，并合理安排「焖2份饭 → 次日隔夜饭炒饭」的衔接，直接给出排期修改建议！`
                )
              }
              className="px-4 py-2.5 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>让 AI 帮我排未来 5 天</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`mb-5 px-4 py-2.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Weekly Ingredient Shortage & Shopping Summary Bar */}
      <div className="mb-6 bg-white border border-stone-200 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-900">
                <ShoppingBasket className="w-4 h-4 text-amber-700" />
                <span>本周食材缺口 & 待买汇总</span>
              </span>
              <span className="text-xs text-stone-500 tabular-nums">
                已排 {weeklySummary.cookDaysCount} 顿自己做 · 已完成 {weeklySummary.completedCount} 顿 · 当前待买清单 {weeklySummary.shoppingCount} 项
              </span>
            </div>

            {weeklySummary.missingList.length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium">
                未来 7 天已排菜谱的必需食材均已在库，无需额外补买！
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {weeklySummary.missingList.map((entry) => (
                  <span
                    key={entry.name}
                    title={`用于：${Array.from(entry.usedBy).join('、')}`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border ${
                      entry.inventoryItem?.onShoppingList
                        ? 'bg-stone-100 border-stone-200 text-stone-700'
                        : 'bg-amber-50 border-amber-200 text-amber-900 font-medium'
                    }`}
                  >
                    <span>{entry.name}</span>
                    {entry.inventoryItem?.onShoppingList && (
                      <span className="text-[10px] text-stone-500">已在待买</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {weeklySummary.unqueuedInventoryIds.length > 0 && (
              <button
                type="button"
                disabled={addingMissingToList}
                onClick={handleAddMissingToShoppingList}
                className="px-3.5 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 disabled:opacity-60 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {addingMissingToList ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>
                  将 {weeklySummary.unqueuedInventoryIds.length} 项缺口加入待买
                </span>
              </button>
            )}
            {onOpenFridge && (
              <button
                type="button"
                onClick={onOpenFridge}
                className="px-3.5 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl whitespace-nowrap cursor-pointer"
              >
                去冰箱与买菜清单
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 7-Day Rolling Cards */}
      <div className="space-y-3.5">
        {dayEntries.map((day, idx) => {
          const isToday = idx === 0;
          const isSaving = Boolean(savingDates[day.dateStr]);
          const noteValue =
            noteDrafts[day.dateStr] !== undefined
              ? noteDrafts[day.dateStr]
              : day.prepChainNote;
          const totalMinutes = day.recipe
            ? day.recipe.prepMinutes + day.recipe.cookMinutes
            : 0;

          return (
            <div
              key={day.dateStr}
              className={`bg-white border rounded-2xl p-4 sm:p-5 transition-colors ${
                day.completed
                  ? 'border-emerald-200 bg-emerald-50/20'
                  : isToday
                  ? 'border-amber-300 shadow-xs'
                  : 'border-stone-200'
              }`}
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Col 1-3: Date + Mode Switch + Completed Toggle */}
                <div className="lg:col-span-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-bold ${
                          isToday ? 'text-amber-900' : 'text-stone-900'
                        }`}
                      >
                        {day.label.full}
                      </span>
                      {isToday && (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 rounded-full">
                          今日
                        </span>
                      )}
                      {isSaving && (
                        <Loader2 className="w-3.5 h-3.5 text-stone-400 animate-spin" />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        persistDayPlan(day.dateStr, { completed: !day.completed })
                      }
                      disabled={isSaving}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        day.completed
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200/70'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {day.completed ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>已完成</span>
                        </>
                      ) : (
                        <>
                          <Circle className="w-3.5 h-3.5" />
                          <span>未完成</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Mode Segmented Control */}
                  <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-xl">
                    {(
                      [
                        { value: 'cook', label: '自己做', icon: ChefHat },
                        { value: 'eat_out', label: '外食', icon: Utensils },
                        { value: 'skip', label: '跳过', icon: SkipForward },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = day.mode === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          disabled={isSaving}
                          onClick={() => persistDayPlan(day.dateStr, { mode: m.value })}
                          className={`py-1.5 px-2 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                            active
                              ? 'bg-stone-900 text-white shadow-2xs'
                              : 'text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Col 4-7: Recipe Selector & Formula */}
                <div className="lg:col-span-5 space-y-2">
                  {day.mode === 'cook' ? (
                    <>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`${day.label.full}晚餐食谱`}
                          value={day.recipe?.id ?? ''}
                          disabled={isSaving}
                          onChange={(e) =>
                            persistDayPlan(day.dateStr, {
                              mode: 'cook',
                              recipeId: e.target.value || null,
                            })
                          }
                          className="flex-1 min-w-0 text-xs sm:text-sm font-semibold text-stone-900 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 focus:outline-none focus:bg-white focus:border-amber-700"
                        >
                          <option value="">-- 选择一道食谱 --</option>
                          {activeRecipes.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.title}（{opt.prepMinutes + opt.cookMinutes}m）
                            </option>
                          ))}
                        </select>

                        {day.recipe && (
                          <button
                            type="button"
                            onClick={() => onCookNow(day.recipe!.id)}
                            className="px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Flame className="w-3.5 h-3.5" />
                            <span>去实操</span>
                          </button>
                        )}
                      </div>

                      {day.recipe ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 px-0.5">
                          <span className="line-clamp-1">{day.recipe.flavorFormula}</span>
                          <span className="tabular-nums shrink-0 text-stone-600">
                            约 {totalMinutes}m · {day.recipe.calories} kcal · 蛋白{' '}
                            {day.recipe.proteinGrams}g
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs text-stone-400 px-0.5">
                          暂未指定菜谱，可从上方下拉挑选或让 AI 统一规划
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="h-full flex items-center px-3.5 py-3 rounded-xl bg-stone-50 border border-dashed border-stone-200 text-xs text-stone-500">
                      {day.mode === 'eat_out'
                        ? '今日安排外食放松，不计入本周生鲜食材缺口。'
                        : '今日跳过晚餐开火，不计入本周生鲜食材缺口。'}
                    </div>
                  )}
                </div>

                {/* Col 8-12: Rice Prep Flag + Editable Prep Chain Note */}
                <div className="lg:col-span-4 space-y-2">
                  {day.mode === 'cook' && (
                    <select
                      aria-label={`${day.label.full}主食与米饭节奏`}
                      value={day.ricePrepFlag}
                      disabled={isSaving}
                      onChange={(e) =>
                        persistDayPlan(day.dateStr, {
                          ricePrepFlag: e.target.value as RicePrepFlag,
                        })
                      }
                      className="w-full text-xs font-medium text-amber-900 bg-amber-50/60 border border-amber-200/80 rounded-xl px-3 py-2 focus:outline-none focus:border-amber-700"
                    >
                      {(Object.keys(RICE_PREP_LABELS) as RicePrepFlag[]).map((flag) => (
                        <option key={flag} value={flag}>
                          主食节奏：{RICE_PREP_LABELS[flag]}
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    type="text"
                    aria-label={`${day.label.full}备菜衔接备注`}
                    value={noteValue}
                    disabled={isSaving}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [day.dateStr]: e.target.value }))
                    }
                    onBlur={() => {
                      if (
                        noteDrafts[day.dateStr] !== undefined &&
                        noteDrafts[day.dateStr] !== day.prepChainNote
                      ) {
                        void persistDayPlan(day.dateStr, {
                          prepChainNote: noteDrafts[day.dateStr].trim(),
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder="备注备菜衔接、解冻提醒或外食计划（失焦自动保存）"
                    className="w-full text-xs text-stone-700 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-stone-400"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
