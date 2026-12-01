import React, { useState } from 'react';
import { Check, Plus, ShoppingBag } from 'lucide-react';
import {
  KitchenItem,
  ItemCategory,
  ShoppingBudgetSummary
} from '../data/kitchenPlanner';

interface KitchenAuditSectionProps {
  items: KitchenItem[];
  summary: ShoppingBudgetSummary;
  onToggleItem: (id: string) => void;
  onAddCustomItem: (
    name: string,
    category: ItemCategory,
    price: number,
    spec: string
  ) => string | undefined;
}

export const KitchenAuditSection: React.FC<KitchenAuditSectionProps> = ({
  items,
  summary,
  onToggleItem,
  onAddCustomItem
}) => {
  const [filterMode, setFilterMode] = useState<
    'all' | 'to_buy' | 'owned_tools' | 'owned_condiments'
  >('all');

  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<ItemCategory>('fresh');
  const [customPrice, setCustomPrice] = useState('12');
  const [customSpec, setCustomSpec] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredItems = items.filter((item) => {
    if (filterMode === 'all') return true;
    if (filterMode === 'to_buy') return !item.owned;
    if (filterMode === 'owned_tools') return item.owned && item.category === 'tool';
    if (filterMode === 'owned_condiments') {
      return item.owned && item.category === 'condiment';
    }
    return true;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(customPrice);
    const err = onAddCustomItem(customName, customCategory, parsedPrice, customSpec);
    if (err) {
      setFormError(err);
    } else {
      setFormError(null);
      setCustomName('');
      setCustomSpec('');
      setCustomPrice('12');
    }
  };

  const priorityLabel = (item: KitchenItem) => {
    if (item.owned) {
      return item.category === 'tool'
        ? '在库厨具'
        : item.category === 'condiment'
        ? '在库调料/酱料'
        : '本轮已买';
    }
    switch (item.priority) {
      case 'tier1_must':
        return '本轮主力必买';
      case 'tier2_upgrade':
        return '换新配菜组合';
      case 'tier3_pantry':
        return '豆腐与小米粥备货';
      default:
        return '待采购';
    }
  };

  return (
    <section
      id="kitchen-audit"
      aria-labelledby="audit-heading"
      className="max-w-7xl mx-auto px-6 py-12 border-b border-stone-200"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-amber-800 tracking-wide mb-2">
            01. 真实在库盘点 & 本轮换新采购清单
          </p>
          <h2
            id="audit-heading"
            className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
          >
            5 件在库厨具 + 7 组真实调料酱料 + 本轮清爽买菜清单
          </h2>
          <p className="text-sm text-stone-600 mt-2 leading-relaxed">
            已同步你的<strong>迷你电饭煲、四川一级压榨菜籽油、干虾皮、免剥蒜米小香葱，以及家传干果辣椒酱 / 川娃子蒜蓉剁椒 / 盒马番茄沙司</strong>。点击下方卡片随时切换<strong>「已买 / 待买」</strong>，全站菜谱解锁率实时联动。
          </p>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-6 bg-white border border-stone-200 rounded-xl px-5 py-3.5 shrink-0">
          <div>
            <div className="text-xs text-stone-500">当前在库总数</div>
            <div
              data-testid="owned-items-count"
              className="text-xl font-bold text-stone-900 tabular-nums mt-0.5"
            >
              {summary.ownedCount} 项
            </div>
          </div>
          <div>
            <div className="text-xs text-stone-500">菜谱解锁率</div>
            <div
              data-testid="recipe-readiness-pct"
              className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5"
            >
              {summary.readinessPercentage}%
            </div>
          </div>
          <div>
            <div className="text-xs text-stone-500">本轮待买预算</div>
            <div
              data-testid="remaining-budget-cost"
              className="text-xl font-bold text-amber-800 tabular-nums mt-0.5"
            >
              ¥{summary.remainingTotalCost}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div
          role="group"
          aria-label="在库与待购筛选"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-200/80 rounded-xl"
        >
          {[
            { id: 'all', label: `全部 (${items.length})` },
            { id: 'to_buy', label: `本轮待买生鲜 (${summary.toBuyCount})` },
            { id: 'owned_tools', label: '在库厨具 (5)' },
            { id: 'owned_condiments', label: '调料与三大酱料 (7)' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id as typeof filterMode)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                filterMode === tab.id
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-stone-500">
          买菜提醒：本轮主力必买项（五花肉+双款鲜面+番茄豆角）仅约{' '}
          <strong className="tabular-nums text-stone-900">
            ¥{summary.tier1TotalCost}
          </strong>
          ，全程避开土豆与普通辣椒。
        </div>
      </div>

      {/* Items Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {filteredItems.map((item) => (
          <div
            key={item.id}
            className={`p-5 rounded-xl border transition-colors flex flex-col justify-between ${
              item.owned
                ? 'bg-white border-stone-200'
                : 'bg-amber-50/35 border-amber-200/90'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="text-xs text-stone-500 flex flex-wrap items-center gap-1.5">
                  <span
                    className={
                      item.owned
                        ? 'text-emerald-700 font-medium'
                        : 'text-amber-800 font-medium'
                    }
                  >
                    {priorityLabel(item)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{item.spec}</span>
                </div>
                {item.estimatedPrice > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-stone-700 shrink-0">
                    约 ¥{item.estimatedPrice}
                  </span>
                )}
              </div>

              <h3 className="text-base font-bold text-stone-900 mb-1.5">
                {item.name}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed mb-3">
                {item.reason}
              </p>
            </div>

            <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-3">
              <span className="text-xs text-stone-500 line-clamp-2">
                实操：{item.usageTip}
              </span>
              <button
                type="button"
                onClick={() => onToggleItem(item.id)}
                aria-label={`${item.owned ? '移出在库' : '标记已购入库'} ${item.name}`}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  item.owned
                    ? 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    : 'bg-stone-900 text-white hover:bg-stone-800'
                }`}
              >
                {item.owned ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>已在库</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>标记已买</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add Custom Item Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-stone-200 rounded-xl p-5"
      >
        <div className="text-sm font-bold text-stone-900 mb-3">
          顺手补充你冰箱里新买或想买的食材
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
          <div className="sm:col-span-4">
            <label htmlFor="custom-item-name" className="block text-xs text-stone-600 mb-1">
              名称（必填）
            </label>
            <input
              id="custom-item-name"
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="例如：新鲜蒜黄 / 豆腐皮 / 鲜韭叶面"
              className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="custom-item-cat" className="block text-xs text-stone-600 mb-1">
              分类
            </label>
            <select
              id="custom-item-cat"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value as ItemCategory)}
              className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
            >
              <option value="fresh">生鲜肉菜</option>
              <option value="staple">鲜面主食</option>
              <option value="condiment">调料酱汁</option>
              <option value="tool">厨房器具</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="custom-item-price" className="block text-xs text-stone-600 mb-1">
              预估金额 (¥)
            </label>
            <input
              id="custom-item-price"
              type="number"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg tabular-nums focus:outline-none focus:border-stone-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="custom-item-spec" className="block text-xs text-stone-600 mb-1">
              规格备注
            </label>
            <input
              id="custom-item-spec"
              type="text"
              value={customSpec}
              onChange={(e) => setCustomSpec(e.target.value)}
              placeholder="如：200g"
              className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-stone-500"
            />
          </div>

          <div className="sm:col-span-2 sm:pt-5">
            <button
              type="submit"
              className="w-full px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>加入清单</span>
            </button>
          </div>
        </div>
        {formError && (
          <p role="alert" className="text-xs text-red-600 mt-2">
            {formError}
          </p>
        )}
      </form>
    </section>
  );
};
