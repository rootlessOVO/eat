import React, { useState } from 'react';
import { Utensils, ShieldAlert } from 'lucide-react';
import {
  Recipe,
  KitchenItem,
  MealCategory,
  evaluateRecipeReadiness
} from '../data/kitchenPlanner';
import { RECIPE_IMAGE_MAP } from '../utils/recipeImages';

interface ThreeMealsSystemSectionProps {
  recipes: Recipe[];
  kitchenItems: KitchenItem[];
  onLoadAsTonight: (recipeId: string) => void;
  onAssignToDay: (dayIndex: number, recipeId: string) => void;
}

export const ThreeMealsSystemSection: React.FC<ThreeMealsSystemSectionProps> = ({
  recipes,
  kitchenItems,
  onLoadAsTonight,
  onAssignToDay
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | MealCategory>('all');
  const [onlyFreshRotation, setOnlyFreshRotation] = useState(false);
  const [onlyReadyNow, setOnlyReadyNow] = useState(false);
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [assignedFeedback, setAssignedFeedback] = useState<string | null>(null);

  const visibleRecipes = recipes.filter((r) => {
    if (selectedCategory !== 'all' && r.category !== selectedCategory) return false;
    if (onlyFreshRotation && !r.isFreshRotation) return false;
    if (onlyReadyNow && !evaluateRecipeReadiness(r, kitchenItems).isReadyNow) {
      return false;
    }
    return true;
  });

  const categoryLabel = (category: MealCategory) => {
    switch (category) {
      case 'qiangguo_noodles':
        return '鲜湿炝锅面';
      case 'steamed_noodles':
        return '清爽不油蒸面';
      case 'rice_bowl':
        return '换新盖浇饭';
      case 'fried_rice':
        return '控蛋干爽炒饭';
      case 'tofu_porridge':
        return '虎皮煎老豆腐 + 小米粥';
    }
  };

  const handleQuickAssign = (recipeId: string, title: string) => {
    onAssignToDay(1, recipeId);
    setAssignedFeedback(`已将「${title}」排入周一晚餐`);
    setTimeout(() => setAssignedFeedback(null), 2500);
  };

  return (
    <section
      id="recipe-library"
      aria-labelledby="meals-heading"
      className="max-w-7xl mx-auto px-6 py-12 border-b border-stone-200"
    >
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-medium text-amber-800 tracking-wide mb-2">
          02. 专属定制食谱库（已避开吃腻菜 · 零煎蛋 · 零白糖 · 零酸口）
        </p>
        <h2
          id="meals-heading"
          className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
        >
          14 道一人一菜实战方案：鲜面 / 清爽蒸面 / 换新盖饭 / 控蛋炒饭 / 煎豆腐小米粥
        </h2>
        <p className="text-sm text-stone-600 mt-2 leading-relaxed">
          保留你最爱的<strong>河南无糖茄汁炝锅韭叶面、味千虾粉葱油炒饭、猪油干香虎皮煎老豆腐</strong>，并重点换新<strong>豆角清爽蒸面、木须肉、蒜苗豆腐皮、香芹蒜黄、白萝卜虾粉面、口蘑娃娃菜</strong>，彻底告别土豆烧肉与辣椒炒肉的审美疲劳。
        </p>
      </div>

      {/* Interactive Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div
          role="group"
          aria-label="食谱类别筛选"
          className="flex flex-wrap items-center gap-1 p-1 bg-stone-200/80 rounded-xl"
        >
          {[
            { id: 'all', label: `全部 (${recipes.length})` },
            { id: 'qiangguo_noodles', label: '鲜湿炝锅面 (3)' },
            { id: 'steamed_noodles', label: '清爽蒸面 (2)' },
            { id: 'rice_bowl', label: '换新盖浇饭 (4)' },
            { id: 'fried_rice', label: '控蛋炒饭 (3)' },
            { id: 'tofu_porridge', label: '煎豆腐+小米粥 (2)' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedCategory(tab.id as typeof selectedCategory)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === tab.id
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyFreshRotation}
              onChange={(e) => setOnlyFreshRotation(e.target.checked)}
              className="rounded border-stone-300 text-stone-900 focus:ring-stone-500"
            />
            <span>仅看换新搭配</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyReadyNow}
              onChange={(e) => setOnlyReadyNow(e.target.checked)}
              className="rounded border-stone-300 text-stone-900 focus:ring-stone-500"
            />
            <span>仅看当前在库可做</span>
          </label>
        </div>
      </div>

      {assignedFeedback && (
        <div
          role="status"
          className="mb-4 px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium rounded-xl"
        >
          {assignedFeedback}
        </div>
      )}

      {/* Recipes Grid */}
      {visibleRecipes.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center">
          <p className="text-sm text-stone-600 mb-3">
            当前筛选条件下暂无菜谱（可在上方清单中勾选已买生鲜，或取消“仅看当前在库可做”）。
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setOnlyFreshRotation(false);
              setOnlyReadyNow(false);
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors"
          >
            重置筛选条件
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleRecipes.map((recipe) => {
            const readiness = evaluateRecipeReadiness(recipe, kitchenItems);
            const isExpanded = expandedRecipeId === recipe.id;
            const imageSrc = RECIPE_IMAGE_MAP[recipe.imageKey];

            return (
              <article
                key={recipe.id}
                className="bg-white border border-stone-200 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-48 bg-stone-100 overflow-hidden">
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
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 text-white flex items-end justify-between gap-2">
                      <div>
                        <div className="text-xs text-amber-200 flex items-center gap-2">
                          <span>{categoryLabel(recipe.category)}</span>
                          {recipe.isFreshRotation && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-300 font-medium">换新不重样</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-lg font-bold tracking-tight">
                          {recipe.title}
                        </h3>
                      </div>
                      <span className="text-xs tabular-nums text-stone-200 shrink-0">
                        {recipe.prepMinutes + recipe.cookMinutes} 分钟
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                      <span>
                        {readiness.isReadyNow ? (
                          <strong className="text-emerald-700">当前食材可直接做</strong>
                        ) : (
                          <span className="text-amber-800">
                            待补生鲜：{readiness.missingItems.map((m) => m.name.split('（')[0]).join('、')}
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{recipe.calories} kcal</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">蛋白质 {recipe.proteinGrams}g</span>
                    </div>

                    <p className="text-xs font-medium text-stone-800 bg-stone-50 border border-stone-200/80 rounded-lg p-3 leading-relaxed">
                      {recipe.flavorFormula}
                    </p>

                    <div className="text-xs text-amber-900 bg-amber-50/60 border border-amber-200/70 rounded-lg p-2.5 flex items-start gap-2 leading-relaxed">
                      <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{recipe.antiFailRule}</span>
                    </div>

                    <p className="text-xs text-stone-600 leading-relaxed">
                      {recipe.soloPortionNote}
                    </p>

                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-stone-100 space-y-2.5">
                        <div className="text-xs font-bold text-stone-900">
                          完整分步实操：
                        </div>
                        {recipe.steps.map((st, i) => (
                          <div key={st.id} className="text-xs text-stone-600 leading-relaxed">
                            <strong className="text-stone-900">
                              步骤 0{i + 1}（{st.deviceLabel}）：
                            </strong>
                            {st.detail}
                          </div>
                        ))}
                        <div className="text-xs text-stone-500 pt-2 border-t border-stone-100">
                          <strong className="text-stone-800">酱料分工：</strong>
                          {recipe.sauceDivisionNote}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-stone-50/70 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRecipeId(isExpanded ? null : recipe.id)
                    }
                    className="text-xs font-medium text-stone-700 hover:text-stone-900 underline whitespace-nowrap shrink-0"
                  >
                    {isExpanded ? '收起详细步骤' : '展开详细步骤'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadAsTonight(recipe.id);
                        document
                          .getElementById('today-dinner')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      设为今晚实操
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAssign(recipe.id, recipe.title)}
                      className="px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-200 hover:bg-stone-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      排入周一晚餐
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
