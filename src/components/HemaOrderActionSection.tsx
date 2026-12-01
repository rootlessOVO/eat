import React, { useState } from 'react';
import { CheckCircle2, Ban, Flame, ShieldCheck } from 'lucide-react';
import {
  KITCHEN_PREFERENCES,
  THREE_SAUCES_GUIDE,
  IRON_RULES
} from '../data/kitchenPlanner';

interface HemaOrderActionSectionProps {
  isAllFreshOwned: boolean;
  onMarkAllFreshOwned: () => void;
}

export const HemaOrderActionSection: React.FC<HemaOrderActionSectionProps> = ({
  isAllFreshOwned,
  onMarkAllFreshOwned
}) => {
  const [activeTab, setActiveTab] = useState<'rules' | 'sauces' | 'profile'>('rules');

  return (
    <section
      id="kitchen-memory"
      aria-labelledby="memory-heading"
      className="max-w-7xl mx-auto px-6 py-10 border-b border-stone-200"
    >
      <div className="bg-white border border-stone-200 rounded-2xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 mb-6 border-b border-stone-200">
          <div className="max-w-3xl">
            <p className="text-xs font-medium text-emerald-800 tracking-wide mb-1.5">
              已永久同步至项目根目录 KITCHEN_MEMORY.md · 全站食谱 100% 遵循个人禁忌
            </p>
            <h2
              id="memory-heading"
              className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
            >
              个人厨房记忆档案：红黑榜、三大酱料分工与 7 条防翻车铁律
            </h2>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              {KITCHEN_PREFERENCES.scenario}。下面汇总了你过往实战复盘沉淀下来的核心约束，做饭前扫一眼，彻底告别炒饭粘湿、葱蒜发糊、番茄过甜与豆腐泡塌。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="厨房记忆板块切换"
              className="flex items-center gap-1 p-1 bg-stone-200/80 rounded-xl"
            >
              {[
                { id: 'rules', label: '7条防翻车铁律' },
                { id: 'sauces', label: '三大酱料分工' },
                { id: 'profile', label: '口味红黑榜' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onMarkAllFreshOwned}
              disabled={isAllFreshOwned}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isAllFreshOwned
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-stone-900 text-white hover:bg-stone-800'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isAllFreshOwned ? '本轮生鲜均已在库' : '一键标记本轮生鲜已买齐'}
              </span>
            </button>
          </div>
        </div>

        {/* Tab 1: 7 Iron Rules */}
        {activeTab === 'rules' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {IRON_RULES.map((rule) => (
              <div
                key={rule.id}
                className="bg-stone-50/80 border border-stone-200 rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold text-amber-800 tabular-nums">
                      铁律 {rule.number}
                    </span>
                    <span className="text-[11px] text-stone-500">
                      {rule.lessonSource}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-stone-900 mb-1.5">
                    {rule.title}
                  </h3>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {rule.ruleDetail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 2: Three Specialty Sauces Division */}
        {activeTab === 'sauces' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {THREE_SAUCES_GUIDE.map((sauce) => (
              <div
                key={sauce.id}
                className="bg-amber-50/40 border border-amber-200/80 rounded-xl p-5 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 mb-1">
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                    <span>{sauce.role}</span>
                  </div>
                  <h3 className="text-base font-bold text-stone-900">
                    {sauce.name}
                  </h3>
                  <p className="text-xs text-stone-500 mt-1">{sauce.storage}</p>
                </div>

                <div className="bg-white border border-amber-200/70 rounded-lg p-3 text-xs text-stone-700 leading-relaxed">
                  <strong className="text-amber-900">铁律用法：</strong>
                  {sauce.ironRule}
                </div>

                <div className="text-xs text-stone-600 pt-2 border-t border-amber-200/60">
                  <strong className="text-stone-900">最佳搭档：</strong>
                  {sauce.bestFor}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Likes & Taboos Profile */}
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-900 mb-3">
                <ShieldCheck className="w-4 h-4" />
                <span>偏爱风味与主食（全站优先推荐）</span>
              </div>
              <ul className="space-y-2 text-xs text-stone-700">
                {KITCHEN_PREFERENCES.likes.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-emerald-700 font-bold">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-red-50/40 border border-red-200/80 rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-red-900 mb-3">
                <Ban className="w-4 h-4" />
                <span>绝对雷区与已吃腻组合（全站已屏蔽）</span>
              </div>
              <ul className="space-y-2 text-xs text-stone-700">
                {KITCHEN_PREFERENCES.taboos.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-red-700 font-bold">✕</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
