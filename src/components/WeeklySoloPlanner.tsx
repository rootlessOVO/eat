import React from 'react';
import {
  DayPlan,
  Recipe,
  KitchenItem,
  getNeededShoppingItemsForWeek
} from '../data/kitchenPlanner';

interface WeeklySoloPlannerProps {
  weeklyPlan: DayPlan[];
  recipes: Recipe[];
  kitchenItems: KitchenItem[];
  onChangeDayDinner: (dayIndex: number, recipeId: string) => void;
  onResetWeek: () => void;
  onOpenShoppingModal: () => void;
}

export const WeeklySoloPlanner: React.FC<WeeklySoloPlannerProps> = ({
  weeklyPlan,
  recipes,
  kitchenItems,
  onChangeDayDinner,
  onResetWeek,
  onOpenShoppingModal
}) => {
  const findRecipe = (id: string) => recipes.find((r) => r.id === id);
  const weekNeededItems = getNeededShoppingItemsForWeek(
    weeklyPlan,
    recipes,
    kitchenItems
  );

  return (
    <section
      id="weekly-planner"
      aria-labelledby="planner-heading"
      className="max-w-7xl mx-auto px-6 py-12"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-amber-800 tracking-wide mb-2">
            03. 新一轮工作日「一人一菜」晚餐排期表
          </p>
          <h2
            id="planner-heading"
            className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
          >
            5 天下班晚餐不重样：盖饭 → 控蛋炒饭 → 清爽蒸面 → 茄汁韭叶面 → 煎豆腐小米粥
          </h2>
          <p className="text-sm text-stone-600 mt-2 leading-relaxed">
            严格围绕你「工作日晚上做一顿、一人一菜」的真实节奏编排：<strong>周一迷你电饭煲焖 2 份饭，周二无缝衔接干爽虾粉炒饭</strong>；周三换清爽不油豆角蒸面，周四吃最爱的无糖茄汁鲜韭叶面，周五用猪油干香虎皮煎老豆腐配纯粹小米粥收官。随时可下拉替换任意一天！
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetWeek}
            className="px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            恢复本轮推荐排期
          </button>
          <button
            type="button"
            onClick={onOpenShoppingModal}
            className="px-3.5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            本轮待买 ({weekNeededItems.length})
          </button>
        </div>
      </div>

      {/* High-Density 5-Day Solo Dinner Table */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden mb-8">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                <th className="py-3.5 px-4">日期与主食节奏</th>
                <th className="py-3.5 px-4">下班一人一菜（可下拉换菜）</th>
                <th className="py-3.5 px-4 text-right">耗时 / 营养</th>
                <th className="py-3.5 px-4">备菜衔接与防翻车提醒</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 text-sm">
              {weeklyPlan.map((day) => {
                const dinner = findRecipe(day.dinnerId);
                const totalMinutes = dinner
                  ? dinner.prepMinutes + dinner.cookMinutes
                  : 0;

                return (
                  <tr
                    key={day.dayIndex}
                    className="hover:bg-stone-50/80 transition-colors align-top"
                  >
                    <td className="py-4 px-4 whitespace-nowrap">
                      <div className="font-bold text-stone-900">{day.dayName}</div>
                      <div className="text-xs text-amber-800 mt-0.5">
                        {day.focusLabel}
                      </div>
                    </td>

                    <td className="py-4 px-4 min-w-[280px]">
                      <select
                        aria-label={`${day.dayName}主菜选择`}
                        value={day.dinnerId}
                        onChange={(e) =>
                          onChangeDayDinner(day.dayIndex, e.target.value)
                        }
                        className="w-full text-xs font-medium text-stone-800 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 focus:outline-none focus:border-stone-500"
                      >
                        {recipes.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.title}
                          </option>
                        ))}
                      </select>
                      {dinner && (
                        <div className="text-xs text-stone-500 mt-1.5">
                          {dinner.flavorFormula}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 text-right whitespace-nowrap tabular-nums">
                      <div className="text-sm font-bold text-stone-900">
                        约 {totalMinutes} 分钟
                      </div>
                      <div className="text-xs text-stone-500">
                        {dinner?.calories || 0} kcal · 蛋白 {dinner?.proteinGrams || 0}g
                      </div>
                    </td>

                    <td className="py-4 px-4 text-xs text-stone-600 leading-relaxed min-w-[260px]">
                      {day.prepChainNote}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3 Practical Solo Rhythm Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-amber-800 mb-1">
            五花肉 400g 精准切分法
          </div>
          <h3 className="text-sm font-bold text-stone-900 mb-1.5">
            买回切 4 份平铺冷冻，吃前隔袋泡温水
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            分成 3 份 110g（周一木须肉、周三豆角蒸面、周末蒜苗豆腐皮或口蘑娃娃菜）+ 1 份 40g（周五引猪油干煎老豆腐）。<strong>严禁空气炸锅解冻</strong>，泡30°C温水5–8分钟半解冻最好切薄片！
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-amber-800 mb-1">
            电饭煲「一焖两吃」干爽秘诀
          </div>
          <h3 className="text-sm font-bold text-stone-900 mb-1.5">
            挑松晾 10 分钟 + 半小勺菜籽油敞口冷藏
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            周一焖2人份米饭，最后10分钟糊化别断电。出锅把留给周二的1份立刻挑松晾至微温，滴半小勺四川菜籽油拌匀敞口（或搭厨房纸）冷藏，次日炒饭绝不结硬块。
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-amber-800 mb-1">
            双鲜面保鲜与错峰节奏
          </div>
          <h3 className="text-sm font-bold text-stone-900 mb-1.5">
            扑粉细圆面蒸面，宽鲜韭叶面炝锅汤面
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            两种鲜面各买 1 小份（约200g）放冷藏3–4天内吃完：周三吃扑粉鲜细圆面清爽蒸面，周四吃盒马鲜韭叶面无糖茄汁炝锅面，口感层次完全不同。
          </p>
        </div>
      </div>
    </section>
  );
};
