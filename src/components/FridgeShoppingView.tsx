import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ClipboardCopy,
  Edit3,
  Flame,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Square,
  Trash2,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import type {
  EquipmentItem,
  EquipmentStatus,
  InventoryCategory,
  InventoryItem,
  InventoryManageMode,
  InventoryPriorityTier,
  MealPlan,
  Recipe,
  StockStatus,
  StorageLocation,
} from '../../shared/types';

export interface FridgeShoppingViewProps {
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  mealPlans: MealPlan[];
  recipes: Recipe[];
  onRefresh: () => Promise<void>;
  onAskAi?: (prompt: string) => void;
}

type SubTab = 'fresh' | 'condiments' | 'shopping' | 'equipment';

interface InventoryFormState {
  id?: string;
  name: string;
  category: InventoryCategory;
  manageMode: InventoryManageMode;
  quantity: string;
  unit: string;
  stockStatus: StockStatus;
  storage: StorageLocation;
  inStock: boolean;
  onShoppingList: boolean;
  priority: InventoryPriorityTier;
  purchasedAt: string;
  shelfLifeDays: string;
  estimatedPrice: string;
  spec: string;
  note: string;
}

interface EquipmentFormState {
  id?: string;
  name: string;
  status: EquipmentStatus;
  spec: string;
  capabilitiesText: string;
  restrictionsText: string;
  usageTip: string;
  estimatedPrice: string;
}

function getTodayShanghai(): string {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  return new Date(Date.now() + chinaOffsetMs).toISOString().slice(0, 10);
}

function computeFreshness(
  purchasedAt: string | null,
  shelfLifeDays: number | null
): {
  daysLeft: number;
  label: string;
  tone: 'expired' | 'warning' | 'ok';
} | null {
  if (!purchasedAt || shelfLifeDays === null || shelfLifeDays <= 0) return null;
  const startParts = purchasedAt.slice(0, 10).split('-').map(Number);
  const todayParts = getTodayShanghai().split('-').map(Number);
  if (startParts.length !== 3 || todayParts.length !== 3) return null;
  const startMs = Date.UTC(startParts[0], startParts[1] - 1, startParts[2]);
  const todayMs = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
  const expireMs = startMs + shelfLifeDays * 86_400_000;
  const daysLeft = Math.round((expireMs - todayMs) / 86_400_000);
  if (daysLeft < 0) {
    return {
      daysLeft,
      label: `已过期 ${Math.abs(daysLeft)} 天`,
      tone: 'expired',
    };
  }
  if (daysLeft === 0) {
    return {
      daysLeft,
      label: '今天到期',
      tone: 'expired',
    };
  }
  if (daysLeft <= 2) {
    return {
      daysLeft,
      label: `剩 ${daysLeft} 天（临期）`,
      tone: 'warning',
    };
  }
  return {
    daysLeft,
    label: `剩 ${daysLeft} 天`,
    tone: 'ok',
  };
}

function storageLabel(storage: StorageLocation): string {
  switch (storage) {
    case 'fridge':
      return '冷藏';
    case 'freezer':
      return '冷冻';
    case 'pantry':
      return '常温';
  }
}

function storageBadgeClass(storage: StorageLocation): string {
  switch (storage) {
    case 'fridge':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'freezer':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'pantry':
      return 'bg-stone-100 text-stone-700 border-stone-200';
  }
}

function categoryLabel(category: InventoryCategory): string {
  switch (category) {
    case 'fresh':
      return '生鲜肉菜';
    case 'staple':
      return '主食鲜面';
    case 'condiment':
      return '调料酱料';
  }
}

function priorityLabel(priority: InventoryPriorityTier): string {
  switch (priority) {
    case 'owned':
      return '常备';
    case 'tier1_must':
      return '主力必买';
    case 'tier2_upgrade':
      return '换新配菜';
    case 'tier3_pantry':
      return '补货备选';
  }
}

function equipmentStatusMeta(status: EquipmentStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'owned':
      return {
        label: '在用',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'wishlist':
      return {
        label: '待添置',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'idle':
      return {
        label: '闲置',
        badgeClass: 'bg-stone-100 text-stone-600 border-stone-200',
      };
  }
}

function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/（.*?）|\(.*?\)/g, '')
    .replace(/[\s/·、,，]/g, '')
    .trim();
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

function createEmptyInventoryForm(defaultTab: SubTab): InventoryFormState {
  const isCondiment = defaultTab === 'condiments';
  const isShopping = defaultTab === 'shopping';
  return {
    name: '',
    category: isCondiment ? 'condiment' : 'fresh',
    manageMode: isCondiment ? 'status' : 'portion',
    quantity: '2',
    unit: '份',
    stockStatus: isShopping ? 'out' : 'plenty',
    storage: isCondiment ? 'pantry' : 'fridge',
    inStock: !isShopping,
    onShoppingList: isShopping,
    priority: isShopping ? 'tier1_must' : 'owned',
    purchasedAt: !isShopping ? getTodayShanghai() : '',
    shelfLifeDays: isCondiment ? '' : '4',
    estimatedPrice: '15',
    spec: '',
    note: '',
  };
}

function createEmptyEquipmentForm(): EquipmentFormState {
  return {
    name: '',
    status: 'owned',
    spec: '',
    capabilitiesText: '',
    restrictionsText: '',
    usageTip: '',
    estimatedPrice: '0',
  };
}

export const FridgeShoppingView: React.FC<FridgeShoppingViewProps> = ({
  inventory,
  equipment,
  mealPlans,
  recipes,
  onRefresh,
  onAskAi,
}) => {
  const [activeTab, setActiveTab] = useState<SubTab>('fresh');
  const [storageFilter, setStorageFilter] = useState<'all' | StorageLocation>('all');
  const [selectedShoppingIds, setSelectedShoppingIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedMemo, setCopiedMemo] = useState(false);

  // Inventory Modal
  const [showInvModal, setShowInvModal] = useState(false);
  const [invForm, setInvForm] = useState<InventoryFormState>(() =>
    createEmptyInventoryForm('fresh')
  );
  const [invSubmitting, setInvSubmitting] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);

  // Equipment Modal
  const [showEqModal, setShowEqModal] = useState(false);
  const [eqForm, setEqForm] = useState<EquipmentFormState>(createEmptyEquipmentForm);
  const [eqSubmitting, setEqSubmitting] = useState(false);
  const [eqError, setEqError] = useState<string | null>(null);

  // Inline delete confirm
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);
  const [confirmDeleteEqId, setConfirmDeleteEqId] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Derived lists
  const freshAndStaples = useMemo(() => {
    return inventory
      .filter((item) => item.inStock && item.category !== 'condiment')
      .sort((a, b) => {
        const fa = computeFreshness(a.purchasedAt, a.shelfLifeDays);
        const fb = computeFreshness(b.purchasedAt, b.shelfLifeDays);
        const da = fa ? fa.daysLeft : 9999;
        const db = fb ? fb.daysLeft : 9999;
        if (da !== db) return da - db;
        return a.name.localeCompare(b.name, 'zh-CN');
      });
  }, [inventory]);

  const filteredFreshAndStaples = useMemo(() => {
    if (storageFilter === 'all') return freshAndStaples;
    return freshAndStaples.filter((item) => item.storage === storageFilter);
  }, [freshAndStaples, storageFilter]);

  const expiringCount = useMemo(() => {
    return freshAndStaples.filter((item) => {
      const f = computeFreshness(item.purchasedAt, item.shelfLifeDays);
      return f !== null && f.daysLeft <= 2;
    }).length;
  }, [freshAndStaples]);

  const condiments = useMemo(() => {
    const order: Record<StockStatus, number> = { out: 0, low: 1, plenty: 2 };
    return inventory
      .filter((item) => item.category === 'condiment')
      .sort((a, b) => {
        if (order[a.stockStatus] !== order[b.stockStatus]) {
          return order[a.stockStatus] - order[b.stockStatus];
        }
        return a.name.localeCompare(b.name, 'zh-CN');
      });
  }, [inventory]);

  const lowOrOutCondimentsCount = useMemo(
    () => condiments.filter((c) => c.stockStatus !== 'plenty').length,
    [condiments]
  );

  const shoppingList = useMemo(() => {
    const priorityRank: Record<InventoryPriorityTier, number> = {
      tier1_must: 0,
      tier2_upgrade: 1,
      tier3_pantry: 2,
      owned: 3,
    };
    return inventory
      .filter((item) => item.onShoppingList)
      .sort((a, b) => {
        if (priorityRank[a.priority] !== priorityRank[b.priority]) {
          return priorityRank[a.priority] - priorityRank[b.priority];
        }
        return a.name.localeCompare(b.name, 'zh-CN');
      });
  }, [inventory]);

  // Keep selectedShoppingIds synced with existing shoppingList items
  useEffect(() => {
    const validIds = new Set(shoppingList.map((i) => i.id));
    setSelectedShoppingIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [shoppingList]);

  const totalShoppingBudget = useMemo(
    () =>
      shoppingList.reduce(
        (sum, item) => sum + (Number.isFinite(item.estimatedPrice) ? item.estimatedPrice : 0),
        0
      ),
    [shoppingList]
  );

  const selectedShoppingBudget = useMemo(() => {
    const selectedSet = new Set(selectedShoppingIds);
    return shoppingList
      .filter((i) => selectedSet.has(i.id))
      .reduce((sum, i) => sum + (Number.isFinite(i.estimatedPrice) ? i.estimatedPrice : 0), 0);
  }, [shoppingList, selectedShoppingIds]);

  // Upcoming planned meal missing ingredients (not inStock & not already onShoppingList)
  const plannedMissingSuggestions = useMemo(() => {
    const today = getTodayShanghai();
    const upcomingRecipeIds = new Set(
      mealPlans
        .filter((p) => p.planDate >= today && p.mode === 'cook' && !p.completed && p.recipeId)
        .map((p) => p.recipeId as string)
    );
    if (upcomingRecipeIds.size === 0) return [];

    const inStockItems = inventory.filter((i) => i.inStock);
    const shoppingNames = shoppingList.map((i) => normalizeName(i.name));
    const missingMap = new Map<string, { name: string; amount: string; recipeTitle: string }>();

    for (const recipe of recipes) {
      if (!upcomingRecipeIds.has(recipe.id)) continue;
      for (const ing of recipe.requiredIngredients) {
        if (ing.optional) continue;
        const normIng = normalizeName(ing.name);
        if (!normIng) continue;
        const hasInStock = inStockItems.some((inv) => {
          if (ing.inventoryItemId && inv.id === ing.inventoryItemId) return true;
          const normInv = normalizeName(inv.name);
          return normInv.includes(normIng) || normIng.includes(normInv);
        });
        if (hasInStock) continue;
        const alreadyOnList = shoppingNames.some(
          (sn) => sn.includes(normIng) || normIng.includes(sn)
        );
        if (alreadyOnList) continue;
        if (!missingMap.has(normIng)) {
          missingMap.set(normIng, {
            name: ing.name,
            amount: ing.amount,
            recipeTitle: recipe.title,
          });
        }
      }
    }
    return Array.from(missingMap.values()).slice(0, 6);
  }, [mealPlans, recipes, inventory, shoppingList]);

  const sortedEquipment = useMemo(() => {
    const statusOrder: Record<EquipmentStatus, number> = {
      owned: 0,
      wishlist: 1,
      idle: 2,
    };
    return [...equipment].sort((a, b) => {
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      return a.sortOrder - b.sortOrder;
    });
  }, [equipment]);

  const ownedEquipmentCount = useMemo(
    () => equipment.filter((e) => e.status === 'owned').length,
    [equipment]
  );

  // Inventory actions
  const handleAdjustPortion = async (item: InventoryItem, delta: number) => {
    const current = item.quantity ?? 0;
    const nextQty = Math.max(0, Number((current + delta).toFixed(2)));
    const nextStatus: StockStatus =
      nextQty <= 0 ? 'out' : nextQty <= 1 ? 'low' : 'plenty';
    setBusyId(item.id);
    try {
      await apiRequest(`/api/inventory/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          quantity: nextQty,
          stockStatus: nextStatus,
        }),
      });
      await onRefresh();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '更新份数失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkUsedUpToShopping = async (item: InventoryItem) => {
    setBusyId(item.id);
    try {
      await apiRequest(`/api/inventory/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          inStock: false,
          onShoppingList: true,
          stockStatus: 'out',
          ...(item.manageMode === 'portion' ? { quantity: 0 } : {}),
        }),
      });
      await onRefresh();
      showToast('success', `「${item.name}」已标记用完并加入待买清单`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleCondimentStatusChange = async (item: InventoryItem, status: StockStatus) => {
    if (item.stockStatus === status) return;
    setBusyId(item.id);
    try {
      await apiRequest(`/api/inventory/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stockStatus: status,
          inStock: status !== 'out',
        }),
      });
      await onRefresh();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '更新调料状态失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleShoppingFlag = async (item: InventoryItem, onList: boolean) => {
    setBusyId(item.id);
    try {
      await apiRequest(`/api/inventory/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ onShoppingList: onList }),
      });
      await onRefresh();
      showToast(
        'success',
        onList ? `已将「${item.name}」加入待买清单` : `已将「${item.name}」移出待买清单`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleSinglePurchase = async (item: InventoryItem) => {
    setBusyId(item.id);
    try {
      await apiRequest('/api/inventory/batch-purchase', {
        method: 'POST',
        body: JSON.stringify({ ids: [item.id] }),
      });
      await onRefresh();
      showToast('success', `「${item.name}」已买齐并入库`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '入库失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleBatchPurchase = async () => {
    const idsToBuy =
      selectedShoppingIds.length > 0
        ? selectedShoppingIds
        : shoppingList.map((item) => item.id);
    if (idsToBuy.length === 0) return;

    setBatchBusy(true);
    try {
      await apiRequest('/api/inventory/batch-purchase', {
        method: 'POST',
        body: JSON.stringify({ ids: idsToBuy }),
      });
      setSelectedShoppingIds([]);
      await onRefresh();
      showToast('success', `已将 ${idsToBuy.length} 项食材一键入库`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '批量入库失败');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleQuickAddMissingToShopping = async (suggestion: {
    name: string;
    amount: string;
    recipeTitle: string;
  }) => {
    setBusyId(`suggest-${suggestion.name}`);
    try {
      await apiRequest('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          name: suggestion.name,
          category: 'fresh',
          manageMode: 'portion',
          quantity: 1,
          unit: '份',
          stockStatus: 'out',
          storage: 'fridge',
          inStock: false,
          onShoppingList: true,
          priority: 'tier1_must',
          purchasedAt: null,
          shelfLifeDays: 4,
          estimatedPrice: 12,
          spec: suggestion.amount,
          note: `用于排期菜谱：${suggestion.recipeTitle}`,
        }),
      });
      await onRefresh();
      showToast('success', `已将「${suggestion.name}」加入待买清单`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '加入待买失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyShoppingMemo = async () => {
    const targetItems =
      selectedShoppingIds.length > 0
        ? shoppingList.filter((i) => selectedShoppingIds.includes(i.id))
        : shoppingList;
    if (targetItems.length === 0) return;

    const lines = [
      `【一味独食 · 买菜备忘录 ${getTodayShanghai()}】`,
      ...targetItems.map((item, idx) => {
        const specText = item.spec ? `（${item.spec}）` : '';
        const priceText = item.estimatedPrice > 0 ? ` ~¥${item.estimatedPrice}` : '';
        return `${idx + 1}. ${item.name}${specText}${priceText}`;
      }),
      `预估总计：约 ¥${targetItems.reduce((s, i) => s + (i.estimatedPrice || 0), 0)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMemo(true);
      showToast('success', '买菜备忘录已复制到剪贴板');
      window.setTimeout(() => setCopiedMemo(false), 2000);
    } catch {
      showToast('error', '复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleDeleteInventory = async (id: string) => {
    setBusyId(id);
    try {
      await apiRequest(`/api/inventory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteInvId(null);
      await onRefresh();
      showToast('success', '已删除食材条目');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '删除失败');
    } finally {
      setBusyId(null);
    }
  };

  // Inventory Modal handlers
  const openCreateInventoryModal = () => {
    setInvForm(createEmptyInventoryForm(activeTab));
    setInvError(null);
    setShowInvModal(true);
  };

  const openEditInventoryModal = (item: InventoryItem) => {
    setInvForm({
      id: item.id,
      name: item.name,
      category: item.category,
      manageMode: item.manageMode,
      quantity: item.quantity !== null ? String(item.quantity) : '1',
      unit: item.unit ?? '份',
      stockStatus: item.stockStatus,
      storage: item.storage,
      inStock: item.inStock,
      onShoppingList: item.onShoppingList,
      priority: item.priority,
      purchasedAt: item.purchasedAt ?? '',
      shelfLifeDays: item.shelfLifeDays !== null ? String(item.shelfLifeDays) : '',
      estimatedPrice: String(item.estimatedPrice ?? 0),
      spec: item.spec ?? '',
      note: item.note ?? '',
    });
    setInvError(null);
    setShowInvModal(true);
  };

  const handleSubmitInventoryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = invForm.name.trim();
    if (!trimmedName) {
      setInvError('请填写食材或调料名称');
      return;
    }

    const parsedQty =
      invForm.manageMode === 'portion'
        ? Math.max(0, Number(invForm.quantity) || 0)
        : null;
    const parsedShelfLife =
      invForm.shelfLifeDays.trim() !== ''
        ? Math.max(1, Math.round(Number(invForm.shelfLifeDays)))
        : null;
    const parsedPrice = Math.max(0, Number(invForm.estimatedPrice) || 0);

    const payload = {
      name: trimmedName,
      category: invForm.category,
      manageMode: invForm.manageMode,
      quantity: parsedQty,
      unit: invForm.manageMode === 'portion' ? invForm.unit.trim() || '份' : null,
      stockStatus:
        invForm.manageMode === 'portion'
          ? parsedQty && parsedQty > 1
            ? 'plenty'
            : parsedQty && parsedQty > 0
              ? 'low'
              : 'out'
          : invForm.stockStatus,
      storage: invForm.storage,
      inStock: invForm.inStock,
      onShoppingList: invForm.onShoppingList,
      priority: invForm.priority,
      purchasedAt: invForm.purchasedAt.trim() || (invForm.inStock ? getTodayShanghai() : null),
      shelfLifeDays: Number.isFinite(parsedShelfLife ?? NaN) ? parsedShelfLife : null,
      estimatedPrice: parsedPrice,
      spec: invForm.spec.trim(),
      note: invForm.note.trim(),
    };

    setInvSubmitting(true);
    setInvError(null);
    try {
      if (invForm.id) {
        await apiRequest(`/api/inventory/${encodeURIComponent(invForm.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('success', `已更新「${trimmedName}」`);
      } else {
        await apiRequest('/api/inventory', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('success', `已添加「${trimmedName}」`);
      }
      setShowInvModal(false);
      await onRefresh();
    } catch (err) {
      setInvError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setInvSubmitting(false);
    }
  };

  // Equipment Modal handlers
  const openCreateEquipmentModal = () => {
    setEqForm(createEmptyEquipmentForm());
    setEqError(null);
    setShowEqModal(true);
  };

  const openEditEquipmentModal = (eq: EquipmentItem) => {
    setEqForm({
      id: eq.id,
      name: eq.name,
      status: eq.status,
      spec: eq.spec,
      capabilitiesText: eq.capabilities.join('\n'),
      restrictionsText: eq.restrictions.join('\n'),
      usageTip: eq.usageTip,
      estimatedPrice: String(eq.estimatedPrice ?? 0),
    });
    setEqError(null);
    setShowEqModal(true);
  };

  const handleSubmitEquipmentForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = eqForm.name.trim();
    if (!trimmedName) {
      setEqError('请填写厨具名称');
      return;
    }

    const parseLines = (raw: string) =>
      raw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);

    const payload = {
      name: trimmedName,
      status: eqForm.status,
      spec: eqForm.spec.trim(),
      capabilities: parseLines(eqForm.capabilitiesText),
      restrictions: parseLines(eqForm.restrictionsText),
      usageTip: eqForm.usageTip.trim(),
      estimatedPrice: Math.max(0, Number(eqForm.estimatedPrice) || 0),
    };

    setEqSubmitting(true);
    setEqError(null);
    try {
      if (eqForm.id) {
        await apiRequest(`/api/equipment/${encodeURIComponent(eqForm.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('success', `已更新厨具「${trimmedName}」`);
      } else {
        await apiRequest('/api/equipment', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('success', `已添加厨具「${trimmedName}」`);
      }
      setShowEqModal(false);
      await onRefresh();
    } catch (err) {
      setEqError(err instanceof Error ? err.message : '保存厨具失败');
    } finally {
      setEqSubmitting(false);
    }
  };

  const handleDeleteEquipment = async (id: string) => {
    setBusyId(id);
    try {
      await apiRequest(`/api/equipment/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteEqId(null);
      await onRefresh();
      showToast('success', '已删除厨具');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '删除厨具失败');
    } finally {
      setBusyId(null);
    }
  };

  const allShoppingSelected =
    shoppingList.length > 0 && selectedShoppingIds.length === shoppingList.length;

  const toggleSelectAllShopping = () => {
    if (allShoppingSelected) {
      setSelectedShoppingIds([]);
    } else {
      setSelectedShoppingIds(shoppingList.map((i) => i.id));
    }
  };

  const toggleSelectShoppingItem = (id: string) => {
    setSelectedShoppingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <section
      aria-labelledby="fridge-shopping-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6"
    >
      {/* Header & KPI Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-amber-800 tracking-wide mb-1.5">
            冰箱库存 · 常备调料 · 买菜清单 · 厨具红线
          </p>
          <h1
            id="fridge-shopping-heading"
            className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight"
          >
            冰箱与买菜管理
          </h1>
          <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
            生鲜按份扣减并自动追踪保质期，调料一键切换余量，待买清单一键入库或发盒马截图交给 AI 自动识别。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {activeTab === 'equipment' ? (
            <button
              type="button"
              onClick={openCreateEquipmentModal}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>添加厨具</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openCreateInventoryModal}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>添加食材/调料</span>
            </button>
          )}
          {onAskAi && (
            <button
              type="button"
              onClick={() => onAskAi('我刚买了菜，请帮我识别截图并入库')}
              className="px-3.5 py-2.5 text-xs sm:text-sm font-medium text-amber-900 bg-amber-100/90 hover:bg-amber-200/80 border border-amber-200 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>发截图让 AI 入库</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-stone-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-stone-500">在库生鲜与主食</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold text-stone-900 tabular-nums">
              {freshAndStaples.length} 项
            </span>
            {expiringCount > 0 && (
              <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md tabular-nums">
                {expiringCount} 项临期
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-stone-500">常备调料与酱料</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold text-stone-900 tabular-nums">
              {condiments.length} 组
            </span>
            {lowOrOutCondimentsCount > 0 ? (
              <span className="text-xs font-medium text-amber-800 tabular-nums">
                {lowOrOutCondimentsCount} 组偏少/用完
              </span>
            ) : (
              <span className="text-xs font-medium text-emerald-700">全部充足</span>
            )}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-stone-500">待买清单预估</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold text-amber-800 tabular-nums">
              ¥{totalShoppingBudget}
            </span>
            <span className="text-xs text-stone-500 tabular-nums">
              {shoppingList.length} 项待买
            </span>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-stone-500">厨具库</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold text-stone-900 tabular-nums">
              {ownedEquipmentCount} 件在用
            </span>
            <span className="text-xs text-stone-500 tabular-nums">
              共 {equipment.length} 件
            </span>
          </div>
        </div>
      </div>

      {/* Toast Feedback */}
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

      {/* Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="冰箱与采购视图切换"
          className="flex items-center gap-1 p-1 bg-stone-200/80 rounded-xl overflow-x-auto"
        >
          {[
            {
              id: 'fresh' as const,
              label: `在库生鲜与主食 (${freshAndStaples.length})`,
              icon: Package,
            },
            {
              id: 'condiments' as const,
              label: `常备调料与酱料 (${condiments.length})`,
              icon: Flame,
            },
            {
              id: 'shopping' as const,
              label: `待买清单 (${shoppingList.length})`,
              icon: ShoppingBag,
            },
            {
              id: 'equipment' as const,
              label: `厨具库 (${equipment.length})`,
              icon: Wrench,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'fresh' && (
          <div className="flex items-center gap-1.5 text-xs">
            {(['all', 'fridge', 'freezer', 'pantry'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setStorageFilter(loc)}
                className={`px-2.5 py-1 rounded-lg border transition-colors whitespace-nowrap ${
                  storageFilter === loc
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
                }`}
              >
                {loc === 'all' ? '全部储藏' : storageLabel(loc)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: In-stock Fresh & Staples */}
      {activeTab === 'fresh' && (
        <div className="space-y-4">
          {filteredFreshAndStaples.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-stone-600">
                当前筛选下暂无在库生鲜或主食。你可以去「待买清单」一键入库，或手动添加刚买的菜。
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openCreateInventoryModal}
                  className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
                >
                  + 手动添加食材
                </button>
                {shoppingList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('shopping')}
                    className="px-4 py-2 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg"
                  >
                    查看待买清单 ({shoppingList.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredFreshAndStaples.map((item) => {
                const freshness = computeFreshness(item.purchasedAt, item.shelfLifeDays);
                const isBusy = busyId === item.id;
                const isConfirmDelete = confirmDeleteInvId === item.id;

                return (
                  <article
                    key={item.id}
                    className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                      freshness?.tone === 'expired'
                        ? 'border-red-300 bg-red-50/20'
                        : freshness?.tone === 'warning'
                          ? 'border-amber-300 bg-amber-50/25'
                          : 'border-stone-200'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${storageBadgeClass(
                              item.storage
                            )}`}
                          >
                            {storageLabel(item.storage)}
                          </span>
                          <span className="text-[11px] text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md">
                            {categoryLabel(item.category)}
                          </span>
                        </div>
                        {freshness && (
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border tabular-nums shrink-0 ${
                              freshness.tone === 'expired'
                                ? 'bg-red-100 text-red-800 border-red-200'
                                : freshness.tone === 'warning'
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {freshness.label}
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-base font-bold text-stone-900 leading-snug">
                          {item.name}
                        </h3>
                        {(item.spec || item.purchasedAt) && (
                          <p className="text-xs text-stone-500 mt-0.5 flex flex-wrap items-center gap-2">
                            {item.spec && <span>{item.spec}</span>}
                            {item.purchasedAt && (
                              <span className="tabular-nums">购于 {item.purchasedAt}</span>
                            )}
                          </p>
                        )}
                      </div>

                      {item.note && (
                        <p className="text-xs text-stone-600 leading-relaxed bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-2">
                          {item.note}
                        </p>
                      )}
                    </div>

                    {/* Controls */}
                    <div className="space-y-3 pt-3 border-t border-stone-100">
                      {item.manageMode === 'portion' ? (
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs text-stone-500">剩余份量</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy || (item.quantity ?? 0) <= 0}
                              onClick={() => handleAdjustPortion(item, -1)}
                              aria-label={`减少 ${item.name} 份数`}
                              className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-200 disabled:opacity-40 flex items-center justify-center text-stone-800 transition-colors"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="min-w-[56px] text-center text-sm font-bold text-stone-900 tabular-nums">
                              {item.quantity ?? 0} {item.unit || '份'}
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdjustPortion(item, 1)}
                              aria-label={`增加 ${item.name} 份数`}
                              className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-200 disabled:opacity-40 flex items-center justify-center text-stone-800 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-stone-500">当前余量</span>
                          <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-lg">
                            {(
                              [
                                { id: 'plenty', label: '充足' },
                                { id: 'low', label: '偏少' },
                                { id: 'out', label: '用完' },
                              ] as const
                            ).map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCondimentStatusChange(item, st.id)}
                                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                                  item.stockStatus === st.id
                                    ? st.id === 'plenty'
                                      ? 'bg-emerald-600 text-white'
                                      : st.id === 'low'
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-red-600 text-white'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMarkUsedUpToShopping(item)}
                            className="px-2.5 py-1.5 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors whitespace-nowrap"
                          >
                            标记用完/加入待买
                          </button>
                          {freshness && freshness.daysLeft <= 2 && onAskAi && (
                            <button
                              type="button"
                              onClick={() =>
                                onAskAi(
                                  `冰箱里的「${item.name}」快过期了（${freshness.label}），帮我推荐一道今晚就能消耗它的菜`
                                )
                              }
                              className="px-2 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors whitespace-nowrap"
                            >
                              AI 清冰箱
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditInventoryModal(item)}
                            aria-label={`编辑 ${item.name}`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isConfirmDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteInventory(item.id)}
                                className="px-2 py-1 text-[11px] font-medium bg-red-600 text-white rounded-md hover:bg-red-700"
                              >
                                确认
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInvId(null)}
                                className="px-1.5 py-1 text-[11px] text-stone-500 hover:text-stone-800"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInvId(item.id)}
                              aria-label={`删除 ${item.name}`}
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Condiments & Sauces */}
      {activeTab === 'condiments' && (
        <div className="space-y-4">
          {condiments.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-stone-600">还没有记录常备调料与酱料。</p>
              <button
                type="button"
                onClick={openCreateInventoryModal}
                className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
              >
                + 添加常备调料
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {condiments.map((item) => {
                const isBusy = busyId === item.id;
                const isConfirmDelete = confirmDeleteInvId === item.id;
                const needsRestock = item.stockStatus === 'low' || item.stockStatus === 'out';

                return (
                  <article
                    key={item.id}
                    className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                      item.stockStatus === 'out'
                        ? 'border-red-200 bg-red-50/20'
                        : item.stockStatus === 'low'
                          ? 'border-amber-200 bg-amber-50/25'
                          : 'border-stone-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${storageBadgeClass(
                            item.storage
                          )}`}
                        >
                          {storageLabel(item.storage)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditInventoryModal(item)}
                            aria-label={`编辑 ${item.name}`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isConfirmDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteInventory(item.id)}
                                className="px-2 py-1 text-[11px] font-medium bg-red-600 text-white rounded-md"
                              >
                                确认
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInvId(null)}
                                className="px-1.5 py-1 text-[11px] text-stone-500"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInvId(item.id)}
                              aria-label={`删除 ${item.name}`}
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 className="text-base font-bold text-stone-900">{item.name}</h3>
                      {item.spec && <p className="text-xs text-stone-500">{item.spec}</p>}
                      {item.note && (
                        <p className="text-xs text-stone-600 leading-relaxed">{item.note}</p>
                      )}
                    </div>

                    <div className="space-y-3 pt-3 border-t border-stone-100">
                      {/* 3-state segmented toggle */}
                      <div
                        role="group"
                        aria-label={`${item.name} 余量状态`}
                        className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-xl"
                      >
                        {(
                          [
                            { id: 'plenty', label: '充足' },
                            { id: 'low', label: '偏少' },
                            { id: 'out', label: '用完' },
                          ] as const
                        ).map((opt) => {
                          const selected = item.stockStatus === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCondimentStatusChange(item, opt.id)}
                              className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                                selected
                                  ? opt.id === 'plenty'
                                    ? 'bg-emerald-700 text-white shadow-xs'
                                    : opt.id === 'low'
                                      ? 'bg-amber-700 text-white shadow-xs'
                                      : 'bg-red-700 text-white shadow-xs'
                                  : 'text-stone-600 hover:text-stone-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {needsRestock && (
                        <button
                          type="button"
                          disabled={isBusy || item.onShoppingList}
                          onClick={() => handleToggleShoppingFlag(item, true)}
                          className={`w-full py-1.5 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                            item.onShoppingList
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 cursor-default'
                              : 'bg-stone-900 text-white hover:bg-stone-800'
                          }`}
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>{item.onShoppingList ? '已在待买清单' : '加入待买清单'}</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Shopping List */}
      {activeTab === 'shopping' && (
        <div className="space-y-5">
          {/* Action Toolbar */}
          <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={toggleSelectAllShopping}
                disabled={shoppingList.length === 0}
                className="flex items-center gap-2 text-xs font-medium text-stone-700 hover:text-stone-900 disabled:opacity-40"
              >
                {allShoppingSelected ? (
                  <CheckSquare className="w-4 h-4 text-stone-900" />
                ) : (
                  <Square className="w-4 h-4 text-stone-400" />
                )}
                <span>{allShoppingSelected ? '取消全选' : '全选待买项'}</span>
              </button>

              <div className="text-xs text-stone-600">
                预估总预算：
                <strong className="text-base font-bold text-amber-800 tabular-nums ml-1">
                  ¥{totalShoppingBudget}
                </strong>
                {selectedShoppingIds.length > 0 && (
                  <span className="ml-2 text-stone-500 tabular-nums">
                    （已选 {selectedShoppingIds.length} 项 · 约 ¥{selectedShoppingBudget}）
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={shoppingList.length === 0 || batchBusy}
                onClick={handleBatchPurchase}
                className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-40 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {batchBusy
                    ? '入库中...'
                    : selectedShoppingIds.length > 0
                      ? `一键买齐入库 (${selectedShoppingIds.length})`
                      : '一键买齐入库'}
                </span>
              </button>

              <button
                type="button"
                disabled={shoppingList.length === 0}
                onClick={handleCopyShoppingMemo}
                className="px-3.5 py-2 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-40 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>{copiedMemo ? '已复制备忘录' : '一键复制买菜备忘录'}</span>
              </button>

              {onAskAi && (
                <button
                  type="button"
                  onClick={() => onAskAi('我刚买了菜，请帮我识别截图并入库')}
                  className="px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>发盒马截图让 AI 入库</span>
                </button>
              )}
            </div>
          </div>

          {/* Upcoming Meal Plan Missing Suggestions */}
          {plannedMissingSuggestions.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <Utensils className="w-3.5 h-3.5" />
                <span>根据未来排期检测到的缺口食材（点击可一键加入待买）</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {plannedMissingSuggestions.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    disabled={busyId === `suggest-${s.name}`}
                    onClick={() => handleQuickAddMissingToShopping(s)}
                    className="px-3 py-1.5 bg-white hover:bg-amber-100/70 border border-amber-200 rounded-xl text-xs text-stone-800 flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3 h-3 text-amber-800" />
                    <span className="font-medium">{s.name}</span>
                    <span className="text-stone-400">({s.recipeTitle})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Shopping List Items */}
          {shoppingList.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-stone-600">
                待买清单已清空，本轮想做的菜都可以安心开火啦！
              </p>
              <button
                type="button"
                onClick={openCreateInventoryModal}
                className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
              >
                + 添加待买食材
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {shoppingList.map((item) => {
                const checked = selectedShoppingIds.includes(item.id);
                const isBusy = busyId === item.id;
                const isConfirmDelete = confirmDeleteInvId === item.id;

                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                      checked
                        ? 'bg-amber-50/50 border-amber-400'
                        : 'bg-white border-stone-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleSelectShoppingItem(item.id)}
                          className="flex items-center gap-2 text-left group"
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-amber-800 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-stone-400 group-hover:text-stone-700 shrink-0" />
                          )}
                          <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                            {priorityLabel(item.priority)}
                          </span>
                          <span className="text-[11px] text-stone-500">
                            {categoryLabel(item.category)}
                          </span>
                        </button>
                        {item.estimatedPrice > 0 && (
                          <span className="text-xs font-bold text-stone-800 tabular-nums shrink-0">
                            约 ¥{item.estimatedPrice}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-stone-900">{item.name}</h3>
                      {item.spec && <p className="text-xs text-stone-500">{item.spec}</p>}
                      {item.note && (
                        <p className="text-xs text-stone-600 leading-relaxed">{item.note}</p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSinglePurchase(item)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>已买入库</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleShoppingFlag(item, false)}
                          className="px-2.5 py-1.5 text-xs text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors whitespace-nowrap"
                        >
                          暂不买
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditInventoryModal(item)}
                          aria-label={`编辑 ${item.name}`}
                          className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {isConfirmDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteInventory(item.id)}
                              className="px-2 py-1 text-[11px] font-medium bg-red-600 text-white rounded-md"
                            >
                              确认
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInvId(null)}
                              className="px-1.5 py-1 text-[11px] text-stone-500"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteInvId(item.id)}
                            aria-label={`删除 ${item.name}`}
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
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
        </div>
      )}

      {/* TAB 4: Equipment Library */}
      {activeTab === 'equipment' && (
        <div className="space-y-4">
          {sortedEquipment.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-stone-600">还没有录入厨房器具。</p>
              <button
                type="button"
                onClick={openCreateEquipmentModal}
                className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
              >
                + 添加第一件厨具
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sortedEquipment.map((eq) => {
                const statusInfo = equipmentStatusMeta(eq.status);
                const isBusy = busyId === eq.id;
                const isConfirmDelete = confirmDeleteEqId === eq.id;

                return (
                  <article
                    key={eq.id}
                    className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-xs font-medium px-2.5 py-0.5 rounded-md border ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                          {eq.estimatedPrice > 0 && (
                            <span className="text-xs text-stone-500 tabular-nums">
                              参考 ¥{eq.estimatedPrice}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditEquipmentModal(eq)}
                            aria-label={`编辑 ${eq.name}`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isConfirmDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteEquipment(eq.id)}
                                className="px-2 py-1 text-[11px] font-medium bg-red-600 text-white rounded-md"
                              >
                                确认
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEqId(null)}
                                className="px-1.5 py-1 text-[11px] text-stone-500"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEqId(eq.id)}
                              aria-label={`删除 ${eq.name}`}
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="text-base font-bold text-stone-900">{eq.name}</h3>
                        {eq.spec && <p className="text-xs text-stone-500 mt-0.5">{eq.spec}</p>}
                      </div>

                      {eq.capabilities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {eq.capabilities.map((cap, idx) => (
                            <span
                              key={`${eq.id}-cap-${idx}`}
                              className="text-xs text-stone-700 bg-stone-100 px-2.5 py-1 rounded-lg"
                            >
                              {cap}
                            </span>
                          ))}
                        </div>
                      )}

                      {eq.restrictions.length > 0 && (
                        <div className="bg-red-50/75 border border-red-200 rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-red-800">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>禁令与防翻车红线</span>
                          </div>
                          <ul className="space-y-1 text-xs text-red-900/90 leading-relaxed">
                            {eq.restrictions.map((r, idx) => (
                              <li key={`${eq.id}-res-${idx}`} className="flex items-start gap-1.5">
                                <span className="font-bold">•</span>
                                <span>{r}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {eq.usageTip && (
                      <p className="text-xs text-stone-600 pt-3 border-t border-stone-100 leading-relaxed">
                        <strong className="text-stone-800">实操心得：</strong>
                        {eq.usageTip}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal 1: Add / Edit Inventory */}
      {showInvModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !invSubmitting && setShowInvModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="inv-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-stone-200 rounded-2xl shadow-xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="inv-modal-title" className="text-lg font-bold text-stone-900">
                {invForm.id ? '编辑食材 / 调料' : '添加食材 / 调料'}
              </h2>
              <button
                type="button"
                onClick={() => setShowInvModal(false)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg"
                aria-label="关闭弹窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitInventoryForm} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  名称 *
                </label>
                <input
                  type="text"
                  required
                  value={invForm.name}
                  onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
                  placeholder="例如：精品五花肉 / 鲜韭叶面 / 六月鲜轻盐酱油"
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    分类
                  </label>
                  <select
                    value={invForm.category}
                    onChange={(e) => {
                      const nextCat = e.target.value as InventoryCategory;
                      setInvForm({
                        ...invForm,
                        category: nextCat,
                        manageMode: nextCat === 'condiment' ? 'status' : invForm.manageMode,
                        storage: nextCat === 'condiment' ? 'pantry' : invForm.storage,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  >
                    <option value="fresh">生鲜肉菜</option>
                    <option value="staple">主食鲜面</option>
                    <option value="condiment">调料酱料</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    储存方式
                  </label>
                  <select
                    value={invForm.storage}
                    onChange={(e) =>
                      setInvForm({ ...invForm, storage: e.target.value as StorageLocation })
                    }
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  >
                    <option value="fridge">冷藏</option>
                    <option value="freezer">冷冻</option>
                    <option value="pantry">常温</option>
                  </select>
                </div>
              </div>

              {/* Manage Mode */}
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  库存管理模式
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'portion', label: '按份计数（适合生鲜/主食）' },
                      { id: 'status', label: '按状态（充足/偏少/用完）' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setInvForm({ ...invForm, manageMode: m.id })}
                      className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
                        invForm.manageMode === m.id
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {invForm.manageMode === 'portion' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      数量
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={invForm.quantity}
                      onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      单位
                    </label>
                    <input
                      type="text"
                      value={invForm.unit}
                      onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })}
                      placeholder="份 / 袋 / 盒 / 罐"
                      className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    当前余量状态
                  </label>
                  <select
                    value={invForm.stockStatus}
                    onChange={(e) =>
                      setInvForm({ ...invForm, stockStatus: e.target.value as StockStatus })
                    }
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  >
                    <option value="plenty">充足</option>
                    <option value="low">偏少</option>
                    <option value="out">用完</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    购入日期
                  </label>
                  <input
                    type="date"
                    value={invForm.purchasedAt}
                    onChange={(e) => setInvForm({ ...invForm, purchasedAt: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    保质天数
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={invForm.shelfLifeDays}
                    onChange={(e) => setInvForm({ ...invForm, shelfLifeDays: e.target.value })}
                    placeholder="如：4"
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    预估价格 (¥)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={invForm.estimatedPrice}
                    onChange={(e) => setInvForm({ ...invForm, estimatedPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    规格说明
                  </label>
                  <input
                    type="text"
                    value={invForm.spec}
                    onChange={(e) => setInvForm({ ...invForm, spec: e.target.value })}
                    placeholder="例如：300g / 盒马日日鲜"
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    采购优先级
                  </label>
                  <select
                    value={invForm.priority}
                    onChange={(e) =>
                      setInvForm({
                        ...invForm,
                        priority: e.target.value as InventoryPriorityTier,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  >
                    <option value="tier1_must">主力必买</option>
                    <option value="tier2_upgrade">换新配菜</option>
                    <option value="tier3_pantry">补货备选</option>
                    <option value="owned">常备在库</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  备注 / 处理提示
                </label>
                <input
                  type="text"
                  value={invForm.note}
                  onChange={(e) => setInvForm({ ...invForm, note: e.target.value })}
                  placeholder="例如：分装 4 份冷冻，切勿用空气炸锅解冻"
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invForm.inStock}
                    onChange={(e) =>
                      setInvForm({
                        ...invForm,
                        inStock: e.target.checked,
                        purchasedAt:
                          e.target.checked && !invForm.purchasedAt
                            ? getTodayShanghai()
                            : invForm.purchasedAt,
                      })
                    }
                    className="rounded border-stone-300 text-stone-900"
                  />
                  <span>当前已在库</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invForm.onShoppingList}
                    onChange={(e) =>
                      setInvForm({ ...invForm, onShoppingList: e.target.checked })
                    }
                    className="rounded border-stone-300 text-stone-900"
                  />
                  <span>加入待买清单</span>
                </label>
              </div>

              {invError && (
                <p role="alert" className="text-xs text-red-600">
                  {invError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  disabled={invSubmitting}
                  onClick={() => setShowInvModal(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-xl"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={invSubmitting}
                  className="px-5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-50 rounded-xl"
                >
                  {invSubmitting ? '保存中...' : invForm.id ? '保存修改' : '确认添加'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add / Edit Equipment */}
      {showEqModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !eqSubmitting && setShowEqModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="eq-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-stone-200 rounded-2xl shadow-xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="eq-modal-title" className="text-lg font-bold text-stone-900">
                {eqForm.id ? '编辑厨具' : '添加厨具'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEqModal(false)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg"
                aria-label="关闭弹窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEquipmentForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    厨具名称 *
                  </label>
                  <input
                    type="text"
                    required
                    value={eqForm.name}
                    onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })}
                    placeholder="例如：32cm 熟铁炒锅 / 空气炸锅"
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    状态
                  </label>
                  <select
                    value={eqForm.status}
                    onChange={(e) =>
                      setEqForm({ ...eqForm, status: e.target.value as EquipmentStatus })
                    }
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  >
                    <option value="owned">在用</option>
                    <option value="wishlist">待添置</option>
                    <option value="idle">闲置</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    规格型号
                  </label>
                  <input
                    type="text"
                    value={eqForm.spec}
                    onChange={(e) => setEqForm({ ...eqForm, spec: e.target.value })}
                    placeholder="例如：1.2L 一人食容量"
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    参考价 (¥)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={eqForm.estimatedPrice}
                    onChange={(e) => setEqForm({ ...eqForm, estimatedPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl tabular-nums focus:outline-none focus:border-stone-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  擅长功能（每行一条）
                </label>
                <textarea
                  rows={3}
                  value={eqForm.capabilitiesText}
                  onChange={(e) => setEqForm({ ...eqForm, capabilitiesText: e.target.value })}
                  placeholder={'猛火快炒\n滚汤炝锅\n干煎老豆腐'}
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-red-800 mb-1">
                  使用禁令与红线（每行一条）
                </label>
                <textarea
                  rows={3}
                  value={eqForm.restrictionsText}
                  onChange={(e) => setEqForm({ ...eqForm, restrictionsText: e.target.value })}
                  placeholder="例如：严禁用空气炸锅解冻生冻肉（会把外层吹干、猪油流光）"
                  className="w-full px-3 py-2 text-sm bg-red-50/40 border border-red-200 rounded-xl focus:outline-none focus:border-red-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  实操小贴士
                </label>
                <input
                  type="text"
                  value={eqForm.usageTip}
                  onChange={(e) => setEqForm({ ...eqForm, usageTip: e.target.value })}
                  placeholder="例如：炒菜前空锅烧到微冒青烟再下菜籽油"
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-stone-500"
                />
              </div>

              {eqError && (
                <p role="alert" className="text-xs text-red-600">
                  {eqError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  disabled={eqSubmitting}
                  onClick={() => setShowEqModal(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-xl"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={eqSubmitting}
                  className="px-5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-50 rounded-xl"
                >
                  {eqSubmitting ? '保存中...' : eqForm.id ? '保存修改' : '确认添加'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
