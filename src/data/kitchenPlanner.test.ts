import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_KITCHEN_ITEMS,
  SOLO_RECIPES,
  INITIAL_WEEKLY_PLAN,
  THREE_SAUCES_GUIDE,
  IRON_RULES,
  evaluateRecipeReadiness,
  calculateKitchenSummary,
  toggleItemOwnership,
  addCustomShoppingItem,
  markAllFreshGroceriesOwned,
  getNeededShoppingItemsForWeek
} from './kitchenPlanner';

test('initial inventory contains exact 5 owned tools and 7 owned condiment/sauce groups from KITCHEN_MEMORY.md', () => {
  const owned = INITIAL_KITCHEN_ITEMS.filter((item) => item.owned);
  const ownedTools = owned.filter((item) => item.category === 'tool');
  const ownedCondiments = owned.filter((item) => item.category === 'condiment');
  assert.equal(ownedTools.length, 5);
  assert.equal(ownedCondiments.length, 7);
  assert.ok(ownedTools.some((t) => t.id === 'mini_rice_cooker'));
  assert.ok(ownedCondiments.some((c) => c.id === 'family_nut_chili'));
  assert.ok(ownedCondiments.some((c) => c.id === 'duojiao_sauce'));
  assert.ok(ownedCondiments.some((c) => c.id === 'hema_tomato_sauce'));
});

test('all recipes strictly obey KITCHEN_MEMORY.md taboos (no fried egg/poached egg, no sour/pickled, no sugar in tomato, no air-fryer meat, no tired potato-pork)', () => {
  for (const recipe of SOLO_RECIPES) {
    const titleAndSub = `${recipe.title} ${recipe.subtitle} ${recipe.flavorFormula}`;
    const fullText = `${titleAndSub} ${recipe.steps.map((s) => `${s.title} ${s.detail}`).join(' ')}`;

    // No 荷包蛋 / 太阳蛋 / 煎蛋 as a dish ingredient
    assert.equal(/荷包蛋|太阳蛋/.test(recipe.title), false, `Forbidden egg in title: ${recipe.title}`);
    assert.equal(/酸辣|酸菜|泡菜|糖醋|油醋汁/.test(titleAndSub), false, `Forbidden sour flavor in: ${recipe.title}`);
    assert.equal(/空气炸锅/.test(fullText), false, `Forbidden air-fryer cooking in: ${recipe.title}`);
    assert.equal(/肉糜/.test(titleAndSub), false, `Forbidden minced meat in: ${recipe.title}`);
    assert.equal(/土豆/.test(recipe.title), false, `Tired potato combo in title: ${recipe.title}`);

    // Tomato recipes must explicitly forbid white sugar
    if (recipe.title.includes('茄汁')) {
      assert.ok(
        /严禁加白糖|绝不加糖|无糖/.test(fullText),
        `Tomato recipe must enforce zero white sugar: ${recipe.title}`
      );
    }
  }
});

test('SOLO_RECIPES covers all 5 preferred categories with 14 tailored recipes and 4 tonight featured picks', () => {
  assert.equal(SOLO_RECIPES.length, 14);
  assert.equal(SOLO_RECIPES.filter((r) => r.isFeaturedTonight).length, 4);
  assert.equal(SOLO_RECIPES.filter((r) => r.category === 'qiangguo_noodles').length, 3);
  assert.equal(SOLO_RECIPES.filter((r) => r.category === 'steamed_noodles').length, 2);
  assert.equal(SOLO_RECIPES.filter((r) => r.category === 'rice_bowl').length, 4);
  assert.equal(SOLO_RECIPES.filter((r) => r.category === 'fried_rice').length, 3);
  assert.equal(SOLO_RECIPES.filter((r) => r.category === 'tofu_porridge').length, 2);
});

test('THREE_SAUCES_GUIDE has 3 specialty sauces and IRON_RULES has 7 anti-fail rules', () => {
  assert.equal(THREE_SAUCES_GUIDE.length, 3);
  assert.equal(IRON_RULES.length, 7);
});

test('markAllFreshGroceriesOwned unlocks 100% of recipes', () => {
  const synced = markAllFreshGroceriesOwned(INITIAL_KITCHEN_ITEMS);
  const summary = calculateKitchenSummary(synced, SOLO_RECIPES);
  assert.equal(summary.readinessPercentage, 100);
  for (const recipe of SOLO_RECIPES) {
    assert.equal(evaluateRecipeReadiness(recipe, synced).isReadyNow, true);
  }
});

test('getNeededShoppingItemsForWeek returns exact unowned items required by the 5-day solo dinner plan', () => {
  const needed = getNeededShoppingItemsForWeek(
    INITIAL_WEEKLY_PLAN,
    SOLO_RECIPES,
    INITIAL_KITCHEN_ITEMS
  );
  assert.ok(needed.length >= 4);
  assert.ok(needed.some((i) => i.id === 'buy_pork_belly'));
  assert.ok(needed.some((i) => i.id === 'buy_fresh_noodles_duo'));

  const afterBuyingPork = toggleItemOwnership(INITIAL_KITCHEN_ITEMS, 'buy_pork_belly');
  const neededAfter = getNeededShoppingItemsForWeek(
    INITIAL_WEEKLY_PLAN,
    SOLO_RECIPES,
    afterBuyingPork
  );
  assert.equal(neededAfter.length, needed.length - 1);
});

test('addCustomShoppingItem validates empty names and negative prices', () => {
  const emptyRes = addCustomShoppingItem(INITIAL_KITCHEN_ITEMS, '   ', 'fresh', 15, '');
  assert.ok(emptyRes.error);
  assert.equal(emptyRes.items.length, INITIAL_KITCHEN_ITEMS.length);

  const negRes = addCustomShoppingItem(INITIAL_KITCHEN_ITEMS, '蒜黄', 'fresh', -5, '');
  assert.ok(negRes.error);

  const validRes = addCustomShoppingItem(INITIAL_KITCHEN_ITEMS, '新鲜蒜黄', 'fresh', 9, '200g');
  assert.equal(validRes.error, undefined);
  assert.equal(validRes.items.length, INITIAL_KITCHEN_ITEMS.length + 1);
  assert.equal(validRes.items[validRes.items.length - 1].name, '新鲜蒜黄');
});
