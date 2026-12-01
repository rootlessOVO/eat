import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Code2,
  Loader2,
  PackagePlus,
  PenLine,
  Sparkles,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { AiMessage, ToolProposalItem } from '../../shared/types';

export interface AiProposalCardProps {
  messageId: string;
  proposals: ToolProposalItem[];
  onApplied: (updatedMessage: AiMessage) => void;
  onDataMutated: () => Promise<void>;
  disabled?: boolean;
}

interface ToolBadgeMeta {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
}

const TOOL_META_MAP: Record<string, ToolBadgeMeta> = {
  upsert_inventory_items: {
    label: '更新食材库存',
    icon: PackagePlus,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  delete_inventory_items: {
    label: '删除食材条目',
    icon: Trash2,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  create_recipe: {
    label: '新增食谱',
    icon: ChefHat,
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  update_recipe: {
    label: '微调食谱',
    icon: PenLine,
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  delete_recipe: {
    label: '删除食谱',
    icon: Trash2,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  upsert_meal_plan: {
    label: '更新饮食排期',
    icon: CalendarDays,
    badgeClass: 'bg-stone-100 text-stone-800 border-stone-300',
  },
  upsert_kitchen_memory: {
    label: '更新厨房记忆',
    icon: BookmarkPlus,
    badgeClass: 'bg-orange-50 text-orange-900 border-orange-200',
  },
  upsert_equipment: {
    label: '更新厨具',
    icon: Wrench,
    badgeClass: 'bg-stone-100 text-stone-800 border-stone-300',
  },
};

const INVENTORY_CATEGORY_LABELS: Record<string, string> = {
  fresh: '生鲜',
  staple: '主食',
  condiment: '调料',
};

const STOCK_STATUS_LABELS: Record<string, string> = {
  plenty: '充足',
  low: '偏少',
  out: '用完',
};

const STORAGE_LABELS: Record<string, string> = {
  fridge: '冷藏',
  freezer: '冷冻',
  pantry: '常温',
};

const MEAL_CATEGORY_LABELS: Record<string, string> = {
  qiangguo_noodles: '鲜湿炝锅面',
  steamed_noodles: '清爽蒸面',
  rice_bowl: '盖浇饭',
  fried_rice: '炒饭',
  tofu_porridge: '豆腐/小米粥',
  other: '其他',
};

const MEAL_TYPE_LABELS: Record<string, string> = {
  dinner: '晚餐',
  lunch: '午餐',
  breakfast: '早餐',
};

const PLAN_MODE_LABELS: Record<string, string> = {
  cook: '自己做',
  eat_out: '外食/外卖',
  skip: '跳过',
};

const RICE_FLAG_LABELS: Record<string, string> = {
  cook_two_portions: '一次蒸两顿',
  use_chilled_rice: '用隔夜冷藏米',
  noodle_or_porridge: '面食或粥',
};

const MEMORY_CATEGORY_LABELS: Record<string, string> = {
  preference: '口味偏好',
  taboo: '饮食红线',
  sauce_guide: '酱料分工',
  iron_rule: '防翻车铁律',
  cooldown: '吃腻冷却',
};

const EQUIPMENT_STATUS_LABELS: Record<string, string> = {
  owned: '已拥有',
  wishlist: '待购清单',
  idle: '闲置',
};

const RECIPE_PATCH_FIELD_LABELS: Record<string, string> = {
  title: '菜名',
  subtitle: '副标题',
  category: '分类',
  prepMinutes: '备菜耗时(分)',
  cookMinutes: '烹饪耗时(分)',
  calories: '热量(千卡)',
  proteinGrams: '蛋白质(g)',
  flavorFormula: '味型公式',
  sauceDivisionNote: '酱料分工',
  antiFailRule: '防翻车铁律',
  soloPortionNote: '一人食贴士',
  requiredIngredients: '所需食材',
  steps: '烹饪步骤',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function getToolMeta(toolName: string): ToolBadgeMeta {
  return (
    TOOL_META_MAP[toolName] ?? {
      label: toolName,
      icon: Sparkles,
      badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
    }
  );
}

function renderStructuredArgs(proposal: ToolProposalItem): React.ReactNode {
  const args = proposal.args ?? {};

  switch (proposal.toolName) {
    case 'upsert_inventory_items': {
      const items = Array.isArray(args.items) ? args.items.filter(isRecord) : [];
      if (items.length === 0) return null;
      return (
        <div className="space-y-1.5">
          {items.map((item, idx) => {
            const name = asString(item.name) || `条目 ${idx + 1}`;
            const cat = INVENTORY_CATEGORY_LABELS[asString(item.category)] ?? asString(item.category);
            const qty = asNumber(item.quantity);
            const unit = asString(item.unit);
            const stockStatus = STOCK_STATUS_LABELS[asString(item.stockStatus)];
            const storage = STORAGE_LABELS[asString(item.storage)];
            const shelfLife = asNumber(item.shelfLifeDays);
            const price = asNumber(item.estimatedPrice);
            const spec = asString(item.spec);
            const note = asString(item.note);

            return (
              <div
                key={`${name}-${idx}`}
                className="rounded-md bg-white border border-stone-200/80 px-2.5 py-1.5 text-xs text-stone-700"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-stone-900">{name}</span>
                  {cat && (
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                      {cat}
                    </span>
                  )}
                  {qty !== null && (
                    <span className="tabular-nums rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-800">
                      {qty}
                      {unit || '份'}
                    </span>
                  )}
                  {stockStatus && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                      {stockStatus}
                    </span>
                  )}
                  {storage && (
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                      {storage}
                    </span>
                  )}
                  {item.inStock === true && (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                      入库现货
                    </span>
                  )}
                  {item.onShoppingList === true && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                      加入待买
                    </span>
                  )}
                  {item.onShoppingList === false && (
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                      移出待买
                    </span>
                  )}
                  {shelfLife !== null && (
                    <span className="text-[10px] text-stone-500">保质约 {shelfLife} 天</span>
                  )}
                  {price !== null && price > 0 && (
                    <span className="tabular-nums text-[10px] text-stone-500">¥{price}</span>
                  )}
                </div>
                {(spec || note) && (
                  <p className="mt-1 text-[11px] text-stone-500">
                    {[spec, note].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    case 'delete_inventory_items': {
      const names = Array.isArray(args.names)
        ? args.names.filter((v): v is string => typeof v === 'string')
        : [];
      const ids = Array.isArray(args.ids)
        ? args.ids.filter((v): v is string => typeof v === 'string')
        : [];
      const displayList = names.length > 0 ? names : ids;
      return (
        <div className="flex flex-wrap gap-1.5">
          {displayList.map((label, idx) => (
            <span
              key={`${label}-${idx}`}
              className="rounded-md border border-rose-200 bg-rose-50/70 px-2 py-0.5 text-xs text-rose-800"
            >
              删除：{label}
            </span>
          ))}
        </div>
      );
    }

    case 'create_recipe': {
      const title = asString(args.title);
      const subtitle = asString(args.subtitle);
      const category = MEAL_CATEGORY_LABELS[asString(args.category)] ?? asString(args.category);
      const prep = asNumber(args.prepMinutes);
      const cook = asNumber(args.cookMinutes);
      const kcal = asNumber(args.calories);
      const protein = asNumber(args.proteinGrams);
      const flavorFormula = asString(args.flavorFormula);
      const antiFailRule = asString(args.antiFailRule);
      const ingredients = Array.isArray(args.requiredIngredients)
        ? args.requiredIngredients.filter(isRecord)
        : [];
      const steps = Array.isArray(args.steps) ? args.steps.filter(isRecord) : [];

      return (
        <div className="space-y-2 rounded-md border border-stone-200/80 bg-white p-2.5 text-xs text-stone-700">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-stone-900">{title || '新食谱'}</span>
              {category && (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                  {category}
                </span>
              )}
              {(prep !== null || cook !== null) && (
                <span className="tabular-nums text-[10px] text-stone-500">
                  备菜 {prep ?? 0} 分 + 开火 {cook ?? 0} 分
                </span>
              )}
              {kcal !== null && (
                <span className="tabular-nums text-[10px] text-stone-500">
                  {kcal} kcal / 蛋白 {protein ?? 0}g
                </span>
              )}
            </div>
            {subtitle && <p className="mt-0.5 text-[11px] text-stone-500">{subtitle}</p>}
          </div>
          {flavorFormula && (
            <p className="text-[11px]">
              <span className="font-medium text-stone-800">味型公式：</span>
              {flavorFormula}
            </p>
          )}
          {antiFailRule && (
            <p className="text-[11px] text-amber-900">
              <span className="font-medium">防翻车铁律：</span>
              {antiFailRule}
            </p>
          )}
          {ingredients.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-medium text-stone-800">
                食材清单（{ingredients.length} 项）
              </div>
              <div className="flex flex-wrap gap-1">
                {ingredients.map((ing, idx) => (
                  <span
                    key={idx}
                    className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-700"
                  >
                    {asString(ing.name)} {asString(ing.amount)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {steps.length > 0 && (
            <div className="text-[11px] text-stone-600">
              <span className="font-medium text-stone-800">烹饪步骤：</span>共 {steps.length} 步
              {asString(steps[0]?.title) ? `（首步：${asString(steps[0].title)}）` : ''}
            </div>
          )}
        </div>
      );
    }

    case 'update_recipe': {
      const patch = isRecord(args.patch) ? args.patch : {};
      const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
      return (
        <div className="space-y-1.5 rounded-md border border-stone-200/80 bg-white p-2.5 text-xs text-stone-700">
          {asString(args.recipeId) && (
            <div className="text-[11px] text-stone-500">
              目标食谱 ID：<span className="font-mono text-stone-700">{asString(args.recipeId)}</span>
            </div>
          )}
          {entries.map(([key, value]) => {
            const label = RECIPE_PATCH_FIELD_LABELS[key] ?? key;
            let formatted: string;
            if (Array.isArray(value)) {
              formatted = `更新为 ${value.length} 项`;
            } else if (typeof value === 'string') {
              formatted = value;
            } else {
              formatted = String(value);
            }
            return (
              <div key={key} className="text-[11px]">
                <span className="font-medium text-stone-800">{label}：</span>
                <span className="text-stone-600">{formatted}</span>
              </div>
            );
          })}
        </div>
      );
    }

    case 'delete_recipe': {
      const title = asString(args.title);
      const recipeId = asString(args.recipeId);
      return (
        <div className="rounded-md border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs text-rose-800">
          将删除食谱：<span className="font-medium">{title || recipeId}</span>
        </div>
      );
    }

    case 'upsert_meal_plan': {
      const plans = Array.isArray(args.plans) ? args.plans.filter(isRecord) : [];
      if (plans.length === 0) return null;
      return (
        <div className="space-y-1.5">
          {plans.map((plan, idx) => {
            const planDate = asString(plan.planDate);
            const mealType = MEAL_TYPE_LABELS[asString(plan.mealType) || 'dinner'] ?? '晚餐';
            const mode = PLAN_MODE_LABELS[asString(plan.mode)] ?? asString(plan.mode);
            const recipeTitle = asString(plan.recipeTitle);
            const focusLabel = asString(plan.focusLabel);
            const riceFlag = RICE_FLAG_LABELS[asString(plan.ricePrepFlag)];
            const prepChain = asString(plan.prepChainNote);

            return (
              <div
                key={`${planDate}-${idx}`}
                className="rounded-md border border-stone-200/80 bg-white px-2.5 py-1.5 text-xs text-stone-700"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="tabular-nums font-medium text-stone-900">{planDate}</span>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                    {mealType} · {mode}
                  </span>
                  {recipeTitle && (
                    <span className="font-medium text-amber-900">{recipeTitle}</span>
                  )}
                  {riceFlag && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                      {riceFlag}
                    </span>
                  )}
                </div>
                {(focusLabel || prepChain) && (
                  <p className="mt-1 text-[11px] text-stone-500">
                    {[focusLabel, prepChain].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    case 'upsert_kitchen_memory': {
      const category =
        MEMORY_CATEGORY_LABELS[asString(args.category)] ?? asString(args.category);
      const title = asString(args.title);
      const content = asString(args.content);
      const cooldownDays = asNumber(args.cooldownDays);

      return (
        <div className="space-y-1 rounded-md border border-stone-200/80 bg-white p-2.5 text-xs text-stone-700">
          <div className="flex flex-wrap items-center gap-1.5">
            {category && (
              <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-orange-900">
                {category}
              </span>
            )}
            <span className="font-medium text-stone-900">{title}</span>
            {cooldownDays !== null && (
              <span className="tabular-nums rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                冷却 {cooldownDays} 天
              </span>
            )}
          </div>
          {content && <p className="text-[11px] leading-relaxed text-stone-600">{content}</p>}
        </div>
      );
    }

    case 'upsert_equipment': {
      const name = asString(args.name);
      const status = EQUIPMENT_STATUS_LABELS[asString(args.status)] ?? asString(args.status);
      const spec = asString(args.spec);
      const capabilities = asString(args.capabilities);
      const restrictions = asString(args.restrictions);
      const usageTip = asString(args.usageTip);

      return (
        <div className="space-y-1 rounded-md border border-stone-200/80 bg-white p-2.5 text-xs text-stone-700">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-stone-900">{name}</span>
            {status && (
              <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-700">
                {status}
              </span>
            )}
            {spec && <span className="text-[11px] text-stone-500">{spec}</span>}
          </div>
          {capabilities && (
            <p className="text-[11px]">
              <span className="font-medium text-stone-800">擅长：</span>
              {capabilities}
            </p>
          )}
          {restrictions && (
            <p className="text-[11px] text-rose-700">
              <span className="font-medium">禁令提醒：</span>
              {restrictions}
            </p>
          )}
          {usageTip && (
            <p className="text-[11px] text-stone-500">
              <span className="font-medium text-stone-700">使用技巧：</span>
              {usageTip}
            </p>
          )}
        </div>
      );
    }

    default: {
      const entries = Object.entries(args).filter(([key]) => key !== 'summary');
      if (entries.length === 0) return null;
      return (
        <div className="space-y-1 rounded-md border border-stone-200/80 bg-white p-2.5 text-[11px] text-stone-700">
          {entries.map(([key, value]) => (
            <div key={key} className="break-all">
              <span className="font-medium text-stone-800">{key}：</span>
              <span>{typeof value === 'string' ? value : JSON.stringify(value)}</span>
            </div>
          ))}
        </div>
      );
    }
  }
}

export const AiProposalCard: React.FC<AiProposalCardProps> = ({
  messageId,
  proposals,
  onApplied,
  onDataMutated,
  disabled = false,
}) => {
  const pendingProposals = useMemo(
    () => proposals.filter((p) => p.status === 'pending'),
    [proposals]
  );

  const pendingSignature = useMemo(
    () => pendingProposals.map((p) => p.id).join(','),
    [pendingProposals]
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(pendingProposals.map((p) => p.id))
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [rawJsonIds, setRawJsonIds] = useState<Set<string>>(() => new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'approve' | 'reject' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds(new Set(pendingProposals.map((p) => p.id)));
  }, [pendingSignature]);

  if (proposals.length === 0) {
    return null;
  }

  const hasPending = pendingProposals.length > 0;
  const allConfirmed = proposals.every((p) => p.status === 'confirmed');
  const allRejected = proposals.every((p) => p.status === 'rejected');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleRawJson = (id: string) => {
    setRawJsonIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const applyProposals = async (mode: 'approve' | 'reject') => {
    if (isSubmitting || disabled || !hasPending) return;

    const approvedIds =
      mode === 'approve'
        ? pendingProposals.filter((p) => selectedIds.has(p.id)).map((p) => p.id)
        : [];
    const rejectedIds =
      mode === 'approve'
        ? pendingProposals.filter((p) => !selectedIds.has(p.id)).map((p) => p.id)
        : pendingProposals.map((p) => p.id);

    if (mode === 'approve' && approvedIds.length === 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmittingMode(mode);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `/api/ai/messages/${encodeURIComponent(messageId)}/proposals/apply`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ approvedIds, rejectedIds }),
        }
      );

      if (!res.ok) {
        let errText = `执行失败（HTTP ${res.status}）`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) errText = errJson.error;
        } catch {
          // ignore non-json error
        }
        throw new Error(errText);
      }

      const data = (await res.json()) as {
        message: AiMessage;
        results: Array<{ id: string; status: string; resultMessage: string }>;
      };

      if (data.message) {
        onApplied(data.message);
      }
      if (approvedIds.length > 0) {
        await onDataMutated();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '操作执行失败，请稍后重试');
    } finally {
      setIsSubmitting(false);
      setSubmittingMode(null);
    }
  };

  const selectedCount = pendingProposals.filter((p) => selectedIds.has(p.id)).length;

  return (
    <div
      className={`mt-3 rounded-xl border p-3 transition-colors ${
        hasPending
          ? 'border-amber-300/90 bg-amber-50/50'
          : allConfirmed
            ? 'border-emerald-200 bg-emerald-50/40'
            : 'border-stone-200 bg-stone-50/70'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-200/70">
        <div className="flex items-center gap-1.5">
          {hasPending ? (
            <BookOpen className="h-3.5 w-3.5 text-amber-800 shrink-0" />
          ) : allConfirmed ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
          ) : (
            <XCircle className="h-3.5 w-3.5 text-stone-500 shrink-0" />
          )}
          <span className="text-xs font-semibold tracking-tight text-stone-900">
            {hasPending
              ? '待确认操作卡'
              : allConfirmed
                ? '已确认执行'
                : allRejected
                  ? '已取消操作'
                  : '操作处理完成'}
          </span>
          <span className="tabular-nums rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] text-stone-600 border border-stone-200/80">
            {proposals.length} 项
          </span>
        </div>

        {hasPending && (
          <span className="text-[11px] text-amber-800/90">
            {disabled ? '等待回复完成...' : '勾选后写入厨房数据'}
          </span>
        )}
      </div>

      {/* Proposal Items */}
      <div className="mt-2.5 space-y-2">
        {proposals.map((proposal) => {
          const meta = getToolMeta(proposal.toolName);
          const Icon = meta.icon;
          const isPending = proposal.status === 'pending';
          const isConfirmed = proposal.status === 'confirmed';
          const isChecked = selectedIds.has(proposal.id);
          const isExpanded = expandedIds.has(proposal.id);
          const showRaw = rawJsonIds.has(proposal.id);
          const structuredView = renderStructuredArgs(proposal);

          return (
            <div
              key={proposal.id}
              className={`rounded-lg border p-2.5 transition-colors ${
                isPending
                  ? isChecked
                    ? 'border-amber-200/90 bg-white'
                    : 'border-stone-200 bg-stone-50/70 opacity-75'
                  : isConfirmed
                    ? 'border-emerald-200/80 bg-white/90'
                    : 'border-stone-200/80 bg-white/60'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {isPending ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    disabled={isSubmitting || disabled}
                    onClick={() => toggleSelect(proposal.id)}
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      isChecked
                        ? 'border-amber-800 bg-amber-800 text-white'
                        : 'border-stone-300 bg-white text-transparent hover:border-amber-700'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <Check className="h-3 w-3 stroke-[2.75]" />
                  </button>
                ) : isConfirmed ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                    >
                      <Icon className="h-3 w-3" />
                      {meta.label}
                    </span>

                    {isConfirmed && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100/80 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                        已执行
                      </span>
                    )}
                    {proposal.status === 'rejected' && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-stone-200/70 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                        已取消
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs font-medium leading-relaxed text-stone-900">
                    {proposal.summary || meta.label}
                  </p>

                  {proposal.resultMessage && (
                    <p
                      className={`mt-1 text-[11px] leading-relaxed ${
                        isConfirmed ? 'text-emerald-700' : 'text-stone-500'
                      }`}
                    >
                      {proposal.resultMessage}
                    </p>
                  )}

                  {/* Details Toggle */}
                  <div className="mt-1.5">
                    <button
                      type="button"
                      onClick={() => toggleExpand(proposal.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-800 transition-colors"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-3 w-3" />
                          收起参数详情
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3 w-3" />
                          查看参数详情
                        </>
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-2 space-y-2 rounded-md bg-stone-50 p-2 border border-stone-200/70">
                      {!showRaw && structuredView ? (
                        structuredView
                      ) : (
                        <pre className="max-h-56 overflow-auto rounded bg-stone-900 p-2 text-[10px] leading-relaxed text-stone-100 font-mono">
                          {JSON.stringify(proposal.args, null, 2)}
                        </pre>
                      )}

                      {structuredView && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => toggleRawJson(proposal.id)}
                            className="inline-flex items-center gap-1 text-[10px] text-stone-500 hover:text-stone-800"
                          >
                            <Code2 className="h-3 w-3" />
                            {showRaw ? '返回结构化视图' : '查看原始 JSON'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Error */}
      {errorMessage && (
        <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Action Buttons for Pending Proposals */}
      {hasPending && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-amber-200/70">
          <button
            type="button"
            disabled={isSubmitting || disabled}
            onClick={() => applyProposals('reject')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            {isSubmitting && submittingMode === 'reject' && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            全部取消
          </button>

          <button
            type="button"
            disabled={isSubmitting || disabled || selectedCount === 0}
            onClick={() => applyProposals('approve')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            {isSubmitting && submittingMode === 'approve' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {selectedCount === pendingProposals.length
              ? '确认执行选中项'
              : `确认执行选中项 (${selectedCount}/${pendingProposals.length})`}
          </button>
        </div>
      )}
    </div>
  );
};
