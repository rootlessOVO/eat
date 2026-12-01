import type {
  CookingRating,
  EquipmentStatus,
  InventoryCategory,
  MealCategory,
  MealPlanMode,
  MemoryCategory,
  StockStatus,
} from '../../shared/types';

export interface KitchenContextOptions {
  activeView?: string;
  activeRecipeId?: string | null;
}

interface MemoryRow {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  cooldown_until: string | null;
}

interface EquipmentRow {
  id: string;
  name: string;
  status: EquipmentStatus;
  spec: string;
  capabilities_json: string;
  restrictions_json: string;
  usage_tip: string;
}

interface InventoryRow {
  id: string;
  name: string;
  category: InventoryCategory;
  manage_mode: string;
  quantity: number | null;
  unit: string | null;
  stock_status: StockStatus;
  storage: string;
  in_stock: number;
  on_shopping_list: number;
  purchased_at: string | null;
  shelf_life_days: number | null;
  spec: string;
  note: string;
}

interface RecipeIndexRow {
  id: string;
  title: string;
  category: MealCategory;
  prep_minutes: number;
  cook_minutes: number;
  rating: number | null;
  cook_count: number;
  last_cooked_at: string | null;
}

interface MealPlanRow {
  plan_date: string;
  meal_type: string;
  mode: MealPlanMode;
  recipe_id: string | null;
  focus_label: string;
  prep_chain_note: string;
  rice_prep_flag: string;
  completed: number;
}

interface CookingLogRow {
  recipe_id: string | null;
  recipe_title: string;
  cooked_at: string;
  rating: CookingRating;
  notes: string;
}

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

const MEAL_CATEGORY_LABELS: Record<MealCategory, string> = {
  qiangguo_noodles: '炝锅面',
  steamed_noodles: '蒸面',
  rice_bowl: '盖浇饭',
  fried_rice: '炒饭',
  tofu_porridge: '豆腐/粥',
  other: '其他',
};

const VIEW_LABELS: Record<string, string> = {
  today: '今日开火',
  plan: '饮食排期',
  fridge: '冰箱与采购',
  recipes: '食谱库',
  memory: '记忆与设置',
};

function getChinaDateParts(offsetDays: number = 0): { dateStr: string; weekday: string } {
  const chinaOffsetMs = 8 * 60 * 60 * 1000;
  const target = new Date(Date.now() + chinaOffsetMs + offsetDays * 86_400_000);
  const dateStr = target.toISOString().slice(0, 10);
  const weekday = WEEKDAY_CN[target.getUTCDay()];
  return { dateStr, weekday };
}

function parseDateToUtcDayMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

function safeParseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((v) => String(v).trim()).filter(Boolean);
    }
  } catch {
    // ignore malformed JSON
  }
  return [];
}

function computeDaysLeft(
  purchasedAt: string | null,
  shelfLifeDays: number | null,
  todayDayMs: number
): number | null {
  if (!purchasedAt || shelfLifeDays === null || shelfLifeDays <= 0) {
    return null;
  }
  const purchasedDayMs = parseDateToUtcDayMs(purchasedAt);
  if (purchasedDayMs === null) {
    return null;
  }
  const expireDayMs = purchasedDayMs + shelfLifeDays * 86_400_000;
  return Math.floor((expireDayMs - todayDayMs) / 86_400_000);
}

function formatInventoryQty(item: InventoryRow): string {
  if (item.manage_mode === 'portion' && item.quantity !== null) {
    return `${item.quantity}${item.unit || '份'}`;
  }
  if (item.stock_status === 'low') return '偏少';
  if (item.stock_status === 'out') return '用完';
  return '充足';
}

function formatRatingLabel(rating: CookingRating): string {
  switch (rating) {
    case 'great':
      return '封神';
    case 'ok':
      return '还可以';
    case 'fail':
      return '翻车';
  }
}

/**
 * Queries live D1 kitchen state and compiles a concise, token-efficient Chinese system prompt
 * for the "一味独食" personal solo-cooking assistant.
 */
export async function buildKitchenSystemPrompt(
  db: D1Database,
  opts: KitchenContextOptions = {}
): Promise<string> {
  const today = getChinaDateParts(0);
  const todayDayMs = parseDateToUtcDayMs(today.dateStr) ?? Date.now();
  const nextWeekEnd = getChinaDateParts(6).dateStr;
  const sevenDaysAgo = getChinaDateParts(-7).dateStr;

  const [memoriesRes, equipmentRes, inventoryRes, recipesRes, plansRes, logsRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT id, category, title, content, cooldown_until
           FROM kitchen_memories
           WHERE is_active = 1
           ORDER BY sort_order ASC, created_at ASC`
        )
        .all<MemoryRow>(),
      db
        .prepare(
          `SELECT id, name, status, spec, capabilities_json, restrictions_json, usage_tip
           FROM equipment
           ORDER BY sort_order ASC, created_at ASC`
        )
        .all<EquipmentRow>(),
      db
        .prepare(
          `SELECT id, name, category, manage_mode, quantity, unit, stock_status, storage,
                  in_stock, on_shopping_list, purchased_at, shelf_life_days, spec, note
           FROM inventory_items
           ORDER BY category ASC, name ASC`
        )
        .all<InventoryRow>(),
      db
        .prepare(
          `SELECT id, title, category, prep_minutes, cook_minutes, rating, cook_count, last_cooked_at
           FROM recipes
           WHERE is_archived = 0
           ORDER BY is_featured_tonight DESC, cook_count DESC, title ASC`
        )
        .all<RecipeIndexRow>(),
      db
        .prepare(
          `SELECT plan_date, meal_type, mode, recipe_id, focus_label, prep_chain_note, rice_prep_flag, completed
           FROM meal_plans
           WHERE plan_date >= ? AND plan_date <= ?
           ORDER BY plan_date ASC, meal_type ASC`
        )
        .bind(today.dateStr, nextWeekEnd)
        .all<MealPlanRow>(),
      db
        .prepare(
          `SELECT recipe_id, recipe_title, cooked_at, rating, notes
           FROM cooking_logs
           WHERE substr(cooked_at, 1, 10) >= ?
           ORDER BY cooked_at DESC
           LIMIT 15`
        )
        .bind(sevenDaysAgo)
        .all<CookingLogRow>(),
    ]);

  const memories = memoriesRes.results ?? [];
  const equipment = equipmentRes.results ?? [];
  const inventory = inventoryRes.results ?? [];
  const recipes = recipesRes.results ?? [];
  const plans = plansRes.results ?? [];
  const logs = logsRes.results ?? [];

  const recipeTitleMap = new Map(recipes.map((r) => [r.id, r.title]));

  // 1. Group memories
  const prefs: MemoryRow[] = [];
  const taboos: MemoryRow[] = [];
  const sauceGuides: MemoryRow[] = [];
  const ironRules: MemoryRow[] = [];
  const activeCooldowns: MemoryRow[] = [];

  for (const m of memories) {
    if (m.category === 'preference') prefs.push(m);
    else if (m.category === 'taboo') taboos.push(m);
    else if (m.category === 'sauce_guide') sauceGuides.push(m);
    else if (m.category === 'iron_rule') ironRules.push(m);
    else if (m.category === 'cooldown') {
      const untilDate = m.cooldown_until ? m.cooldown_until.slice(0, 10) : null;
      if (!untilDate || untilDate >= today.dateStr) {
        activeCooldowns.push(m);
      }
    }
  }

  // 2. Partition inventory & flag expiring/low items
  const expiringFresh: string[] = [];
  const inStockFood: string[] = [];
  const inStockCondiments: string[] = [];
  const shoppingList: string[] = [];

  for (const item of inventory) {
    if (item.on_shopping_list === 1) {
      const specPart = item.spec ? `(${item.spec})` : '';
      shoppingList.push(`${item.name}${specPart}[id:${item.id}]`);
    }
    if (item.in_stock !== 1) continue;

    const qtyLabel = formatInventoryQty(item);
    const daysLeft = computeDaysLeft(item.purchased_at, item.shelf_life_days, todayDayMs);

    if (daysLeft !== null && daysLeft <= 2) {
      const urgency =
        daysLeft <= 0 ? '已到期/今日必清' : `临期剩${daysLeft}天`;
      expiringFresh.push(`${item.name}(${qtyLabel}，${urgency})[id:${item.id}]`);
    }

    if (item.category === 'condiment') {
      const warn =
        item.stock_status === 'out'
          ? '【用完】'
          : item.stock_status === 'low'
            ? '【偏少】'
            : '';
      inStockCondiments.push(`${item.name}${warn}[id:${item.id}]`);
    } else {
      const storageTag = item.storage === 'freezer' ? '冷冻' : item.storage === 'pantry' ? '常温' : '冷藏';
      const warn = item.stock_status === 'low' ? '·偏少' : '';
      inStockFood.push(`${item.name}(${qtyLabel}/${storageTag}${warn})[id:${item.id}]`);
    }
  }

  // 3. Format equipment
  const ownedEquipmentLines: string[] = [];
  const otherEquipmentNames: string[] = [];
  for (const eq of equipment) {
    const restrictions = safeParseStringArray(eq.restrictions_json);
    const caps = safeParseStringArray(eq.capabilities_json);
    if (eq.status === 'owned') {
      const parts = [`${eq.name}${eq.spec ? `(${eq.spec})` : ''}[id:${eq.id}]`];
      if (caps.length > 0) parts.push(`擅长:${caps.join('、')}`);
      if (restrictions.length > 0) parts.push(`禁令:${restrictions.join('；')}`);
      ownedEquipmentLines.push(`- ${parts.join('｜')}`);
    } else {
      const label = eq.status === 'wishlist' ? '待购' : '闲置';
      otherEquipmentNames.push(`${eq.name}(${label})`);
    }
  }

  // 4. Format upcoming 7-day meal plans
  const planLines = plans.map((p) => {
    const recipeName = p.recipe_id ? recipeTitleMap.get(p.recipe_id) ?? p.recipe_id : '';
    const modeStr =
      p.mode === 'cook'
        ? `做饭:${recipeName || '未定菜谱'}`
        : p.mode === 'eat_out'
          ? '外食'
          : '跳过';
    const extras = [
      p.focus_label ? `焦点:${p.focus_label}` : '',
      p.prep_chain_note ? `联动:${p.prep_chain_note}` : '',
      p.completed ? '已完成' : '',
    ].filter(Boolean);
    return `- ${p.plan_date}(${p.meal_type}): ${modeStr}${extras.length ? `｜${extras.join('；')}` : ''}`;
  });

  // 5. Format recent 7-day cooking logs
  const logLines = logs.map((l) => {
    const datePart = l.cooked_at.slice(0, 10);
    const notePart = l.notes ? `「${l.notes.slice(0, 50)}」` : '';
    return `- ${datePart} ${l.recipe_title} [${formatRatingLabel(l.rating)}]${notePart}`;
  });

  // 6. Compact recipes index
  const recipeLines = recipes.map((r) => {
    const mins = r.prep_minutes + r.cook_minutes;
    const cat = MEAL_CATEGORY_LABELS[r.category] ?? r.category;
    const meta = [
      cat,
      `${mins}分`,
      r.rating !== null ? `评分${r.rating}` : '',
      r.last_cooked_at ? `上次${r.last_cooked_at.slice(0, 10)}` : '',
    ]
      .filter(Boolean)
      .join('/');
    return `- [${r.id}] ${r.title} (${meta})`;
  });

  // 7. Build concise prompt sections
  const sections: string[] = [
    `你是「一味独食」的个人私厨与厨房管家 AI，专门服务一位工作日晚上一人食做饭的用户。`,
    `今天日期：${today.dateStr}（${today.weekday}，北京时间 Asia/Shanghai）。`,
  ];

  if (opts.activeView || opts.activeRecipeId) {
    const viewName = opts.activeView ? VIEW_LABELS[opts.activeView] ?? opts.activeView : '';
    const activeRecipeTitle = opts.activeRecipeId
      ? recipeTitleMap.get(opts.activeRecipeId)
      : undefined;
    const ctxParts = [
      viewName ? `当前页面：${viewName}` : '',
      opts.activeRecipeId
        ? `正在查看食谱：${activeRecipeTitle ? `${activeRecipeTitle}[id:${opts.activeRecipeId}]` : opts.activeRecipeId}`
        : '',
    ].filter(Boolean);
    if (ctxParts.length > 0) {
      sections.push(`【当前上下文】${ctxParts.join('；')}`);
    }
  }

  sections.push(
    [
      '【核心原则与工具规范】',
      '1. 严格遵守用户的饮食红黑榜禁忌、特色酱料分工、厨具使用禁令和防翻车铁律，绝不踩雷。',
      '2. 优先帮助消耗「临期/快过期」生鲜食材，主动避开处于「吃腻冷却期」的菜品。',
      '3. 需要查看具体步骤、精确配料或按条件检索食谱时，主动调用只读工具 `get_recipe_detail` / `search_recipes` 查清后再回答。',
      '4. 当用户要求新增/修改/删除库存食材、识别买菜小票/盒马截图入库、新增/微调/删除食谱、排未来餐期、更新厨房记忆或厨具时，必须调用对应的写入工具；所有写入工具都会渲染成「待确认操作卡」由用户勾选确认后再写库，因此必须在工具参数中写清简明、准确的中文 `summary`。',
      '5. 回复保持中文、务实、精炼、有人情味，一人食分量和步骤讲究省力高效。',
    ].join('\n')
  );

  if (taboos.length > 0) {
    sections.push(
      `【绝对禁忌（严禁触碰）】\n${taboos.map((m) => `- ${m.title}：${m.content}`).join('\n')}`
    );
  }

  if (prefs.length > 0) {
    sections.push(
      `【口味与场景偏好】\n${prefs.map((m) => `- ${m.title}：${m.content}`).join('\n')}`
    );
  }

  if (sauceGuides.length > 0) {
    sections.push(
      `【特色酱料分工】\n${sauceGuides.map((m) => `- ${m.title}：${m.content}`).join('\n')}`
    );
  }

  if (ironRules.length > 0) {
    sections.push(
      `【防翻车铁律】\n${ironRules.map((m) => `- ${m.title}：${m.content}`).join('\n')}`
    );
  }

  if (activeCooldowns.length > 0) {
    sections.push(
      `【吃腻冷却期（暂不推荐）】\n${activeCooldowns
        .map((m) => `- ${m.title}${m.cooldown_until ? `(冷却至${m.cooldown_until.slice(0, 10)})` : ''}：${m.content}`)
        .join('\n')}`
    );
  }

  if (ownedEquipmentLines.length > 0 || otherEquipmentNames.length > 0) {
    const eqBlock = [
      '【厨房设备与使用禁令】',
      ...ownedEquipmentLines,
      ...(otherEquipmentNames.length > 0 ? [`- 其他设备：${otherEquipmentNames.join('、')}`] : []),
    ];
    sections.push(eqBlock.join('\n'));
  }

  const invLines: string[] = ['【当前冰箱库存与买菜清单】'];
  if (expiringFresh.length > 0) {
    invLines.push(`- ⚠ 临期/优先消耗：${expiringFresh.join('；')}`);
  }
  invLines.push(
    `- 在库食材/主食：${inStockFood.length > 0 ? inStockFood.join('、') : '暂无登记'}`
  );
  invLines.push(
    `- 在库调料/酱料：${inStockCondiments.length > 0 ? inStockCondiments.join('、') : '暂无登记'}`
  );
  if (shoppingList.length > 0) {
    invLines.push(`- 当前待买清单：${shoppingList.join('、')}`);
  }
  sections.push(invLines.join('\n'));

  if (planLines.length > 0) {
    sections.push(`【未来7天饮食排期】\n${planLines.join('\n')}`);
  } else {
    sections.push('【未来7天饮食排期】暂无排期。');
  }

  if (logLines.length > 0) {
    sections.push(`【近7天做饭打卡与复盘】\n${logLines.join('\n')}`);
  }

  if (recipeLines.length > 0) {
    sections.push(
      `【食谱库索引（共${recipes.length}道，详情请调 get_recipe_detail）】\n${recipeLines.join('\n')}`
    );
  }

  return sections.join('\n\n');
}
