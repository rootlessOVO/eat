import { Hono } from 'hono';
import type {
  CookingLog,
  EquipmentItem,
  InventoryItem,
  KitchenMemory,
  MealPlan,
  Recipe,
} from '../../shared/types';
import { fetchAllKitchenData, getChinaDateString } from '../db/mappers';
import type { HonoAppEnv } from '../env';
import { getMaskedAiSettings } from './settings';

function renderKitchenMemoryMarkdown(data: {
  memories: KitchenMemory[];
  equipment: EquipmentItem[];
  inventory: InventoryItem[];
  recipes: Recipe[];
  mealPlans: MealPlan[];
  cookingLogs: CookingLog[];
}): string {
  const today = getChinaDateString(0);
  const activeMemories = data.memories.filter((m) => m.isActive);
  const prefs = activeMemories.filter((m) => m.category === 'preference');
  const taboos = activeMemories.filter((m) => m.category === 'taboo');
  const sauceGuides = activeMemories.filter((m) => m.category === 'sauce_guide');
  const ironRules = activeMemories.filter((m) => m.category === 'iron_rule');
  const cooldowns = activeMemories.filter((m) => m.category === 'cooldown');

  const ownedTools = data.equipment.filter((e) => e.status === 'owned');
  const wishlistTools = data.equipment.filter((e) => e.status === 'wishlist');
  const inStockCondiments = data.inventory.filter(
    (i) => i.category === 'condiment' && i.inStock
  );
  const inStockFresh = data.inventory.filter(
    (i) => i.category !== 'condiment' && i.inStock
  );
  const shoppingItems = data.inventory.filter((i) => i.onShoppingList);

  const lines: string[] = [];
  lines.push('# 一味独食 · 个人厨房实时记忆与数据导出');
  lines.push('');
  lines.push(`> 导出日期：${today}（由云端 D1 实时数据库生成）`);
  lines.push('');
  lines.push('---');
  lines.push('');

  lines.push('## 一、个人饮食画像与红黑榜');
  lines.push('');
  lines.push('### 偏好（✅ 喜欢）');
  for (const p of prefs) {
    lines.push(`- **${p.title}**：${p.content}`);
  }
  lines.push('');
  lines.push('### 绝对雷区（❌ 避免推荐）');
  for (const t of taboos) {
    lines.push(`- **${t.title}**：${t.content}`);
  }
  if (cooldowns.length > 0) {
    lines.push('');
    lines.push('### 当前吃腻冷却期');
    for (const c of cooldowns) {
      const until = c.cooldownUntil ? `（冷却至 ${c.cooldownUntil}）` : '';
      lines.push(`- **${c.title}**${until}：${c.content}`);
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('');

  lines.push('## 二、现有厨具与库存调料');
  lines.push('');
  lines.push(`### 1. 主力厨具（${ownedTools.length} 件）`);
  ownedTools.forEach((tool, idx) => {
    const restrictions =
      tool.restrictions.length > 0 ? `｜⚠️ 禁令：${tool.restrictions.join('；')}` : '';
    lines.push(
      `${idx + 1}. **${tool.name}**（${tool.spec || '主力设备'}）${restrictions}${tool.usageTip ? `｜提示：${tool.usageTip}` : ''}`
    );
  });
  if (wishlistTools.length > 0) {
    lines.push('');
    lines.push('### 计划添置厨具');
    for (const tool of wishlistTools) {
      lines.push(`- **${tool.name}**（约 ¥${tool.estimatedPrice}）：${tool.spec}`);
    }
  }
  lines.push('');

  lines.push('### 2. 三大风味酱料与精准分工');
  sauceGuides.forEach((s, idx) => {
    lines.push(`${idx + 1}. **${s.title}**：${s.content}`);
  });
  lines.push('');

  lines.push(`### 3. 在库常备调料（${inStockCondiments.length} 项）`);
  for (const item of inStockCondiments) {
    lines.push(
      `- **${item.name}**［${item.stockStatus} / ${item.storage}］${item.spec ? `：${item.spec}` : ''}`
    );
  }
  lines.push('');

  lines.push(`### 4. 在库生鲜与主食（${inStockFresh.length} 项）`);
  if (inStockFresh.length === 0) {
    lines.push('- 当前暂无已入库生鲜/主食。');
  } else {
    for (const item of inStockFresh) {
      const qty =
        item.manageMode === 'portion' && item.quantity !== null
          ? `剩 ${item.quantity}${item.unit || '份'}`
          : item.stockStatus;
      lines.push(
        `- **${item.name}**（${qty} / ${item.storage}${item.purchasedAt ? ` / 入库 ${item.purchasedAt}` : ''}）`
      );
    }
  }
  lines.push('');

  lines.push(`### 5. 待购买菜清单（${shoppingItems.length} 项）`);
  if (shoppingItems.length === 0) {
    lines.push('- 待购清单已清空。');
  } else {
    for (const item of shoppingItems) {
      lines.push(
        `- [ ] **${item.name}**（约 ¥${item.estimatedPrice}）${item.spec ? `：${item.spec}` : ''}`
      );
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('');

  lines.push('## 三、实战复盘与「防翻车铁律」');
  lines.push('');
  ironRules.forEach((rule, idx) => {
    lines.push(`${idx + 1}. **${rule.title}**：${rule.content}`);
  });
  lines.push('');
  lines.push('---');
  lines.push('');

  lines.push(`## 四、定制食谱库（共 ${data.recipes.length} 道）`);
  lines.push('');
  const recipeMap = new Map(data.recipes.map((r) => [r.id, r]));
  for (const recipe of data.recipes) {
    const stats =
      recipe.cookCount > 0
        ? `｜已做 ${recipe.cookCount} 次${recipe.rating ? ` / 评分 ${recipe.rating}` : ''}`
        : '';
    lines.push(
      `- **${recipe.title}**（\`${recipe.id}\`，${recipe.prepMinutes + recipe.cookMinutes}分钟${stats}）：${recipe.flavorFormula}`
    );
  }
  lines.push('');

  lines.push('## 五、近期饮食排期');
  lines.push('');
  if (data.mealPlans.length === 0) {
    lines.push('- 暂无排期。');
  } else {
    for (const plan of data.mealPlans) {
      const recipeTitle = plan.recipeId
        ? recipeMap.get(plan.recipeId)?.title || plan.recipeId
        : plan.mode === 'eat_out'
          ? '外食'
          : '跳过';
      const status = plan.completed ? '✅ 已完成' : '⏳ 待执行';
      lines.push(
        `- **${plan.planDate} (${plan.mealType})** ${status} · ${recipeTitle}${plan.focusLabel ? `｜${plan.focusLabel}` : ''}`
      );
    }
  }

  if (data.cookingLogs.length > 0) {
    lines.push('');
    lines.push('## 六、最近做饭打卡与复盘');
    lines.push('');
    for (const log of data.cookingLogs.slice(0, 15)) {
      lines.push(
        `- **${log.cookedAt.slice(0, 10)}** · ${log.recipeTitle}（${log.rating}）${log.notes ? `：${log.notes}` : ''}`
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

export function createBootstrapRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/', async (c) => {
    const [data, aiSettings] = await Promise.all([
      fetchAllKitchenData(c.env.DB),
      getMaskedAiSettings(c.env.DB, c.env),
    ]);

    return c.json({
      ...data,
      aiSettings,
    });
  });

  return router;
}

export function createExportRoutes(): Hono<HonoAppEnv> {
  const router = new Hono<HonoAppEnv>();

  router.get('/json', async (c) => {
    const [data, aiSettings] = await Promise.all([
      fetchAllKitchenData(c.env.DB),
      getMaskedAiSettings(c.env.DB, c.env),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      ...data,
      aiSettings,
    };

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="eat-kitchen-backup.json"',
      },
    });
  });

  router.get('/markdown', async (c) => {
    const data = await fetchAllKitchenData(c.env.DB);
    const markdown = renderKitchenMemoryMarkdown(data);

    return new Response(markdown, {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': 'attachment; filename="KITCHEN_MEMORY.md"',
      },
    });
  });

  return router;
}
