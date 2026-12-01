-- 一味独食 · Cloudflare D1 (SQLite) Schema
-- Idempotent migration script: safe to execute multiple times locally or remotely.

PRAGMA foreign_keys = ON;

-- 1. Personal kitchen memories (preferences, taboos, sauce guides, iron rules, cooldowns)
CREATE TABLE IF NOT EXISTS kitchen_memories (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('preference', 'taboo', 'sauce_guide', 'iron_rule', 'cooldown')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  structured_meta_json TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  cooldown_until TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_kitchen_memories_category_active
  ON kitchen_memories (category, is_active, sort_order);

-- 2. Kitchen equipment & constraints
CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'owned' CHECK (status IN ('owned', 'wishlist', 'idle')),
  spec TEXT NOT NULL DEFAULT '',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  restrictions_json TEXT NOT NULL DEFAULT '[]',
  usage_tip TEXT NOT NULL DEFAULT '',
  estimated_price REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_equipment_status
  ON equipment (status, sort_order);

-- 3. Ingredients, staples, condiments & shopping list
CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('fresh', 'staple', 'condiment')),
  manage_mode TEXT NOT NULL DEFAULT 'status' CHECK (manage_mode IN ('portion', 'status')),
  quantity REAL,
  unit TEXT,
  stock_status TEXT NOT NULL DEFAULT 'plenty' CHECK (stock_status IN ('plenty', 'low', 'out')),
  storage TEXT NOT NULL DEFAULT 'fridge' CHECK (storage IN ('fridge', 'freezer', 'pantry')),
  in_stock INTEGER NOT NULL DEFAULT 0,
  on_shopping_list INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'tier3_pantry',
  purchased_at TEXT,
  shelf_life_days INTEGER,
  estimated_price REAL NOT NULL DEFAULT 0,
  spec TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_category_stock
  ON inventory_items (category, in_stock);

CREATE INDEX IF NOT EXISTS idx_inventory_shopping
  ON inventory_items (on_shopping_list, category);

-- 4. Solo cooking recipes
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('qiangguo_noodles', 'steamed_noodles', 'rice_bowl', 'fried_rice', 'tofu_porridge', 'other')),
  is_featured_tonight INTEGER NOT NULL DEFAULT 0,
  is_fresh_rotation INTEGER NOT NULL DEFAULT 0,
  prep_minutes INTEGER NOT NULL DEFAULT 5,
  cook_minutes INTEGER NOT NULL DEFAULT 10,
  calories INTEGER NOT NULL DEFAULT 500,
  protein_grams INTEGER NOT NULL DEFAULT 20,
  image_key TEXT NOT NULL DEFAULT 'stir_fry',
  core_equipment_ids_json TEXT NOT NULL DEFAULT '[]',
  existing_condiment_ids_json TEXT NOT NULL DEFAULT '[]',
  required_addition_ids_json TEXT NOT NULL DEFAULT '[]',
  required_ingredients_json TEXT NOT NULL DEFAULT '[]',
  flavor_formula TEXT NOT NULL DEFAULT '',
  sauce_division_note TEXT NOT NULL DEFAULT '',
  anti_fail_rule TEXT NOT NULL DEFAULT '',
  solo_portion_note TEXT NOT NULL DEFAULT '',
  steps_json TEXT NOT NULL DEFAULT '[]',
  rating REAL,
  cook_count INTEGER NOT NULL DEFAULT 0,
  last_cooked_at TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recipes_category_featured
  ON recipes (category, is_featured_tonight, is_archived);

-- 5. Daily meal plans (YYYY-MM-DD)
CREATE TABLE IF NOT EXISTS meal_plans (
  id TEXT PRIMARY KEY,
  plan_date TEXT NOT NULL,
  meal_type TEXT NOT NULL DEFAULT 'dinner' CHECK (meal_type IN ('dinner', 'lunch', 'breakfast')),
  mode TEXT NOT NULL DEFAULT 'cook' CHECK (mode IN ('cook', 'eat_out', 'skip')),
  recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  focus_label TEXT NOT NULL DEFAULT '',
  prep_chain_note TEXT NOT NULL DEFAULT '',
  rice_prep_flag TEXT NOT NULL DEFAULT 'noodle_or_porridge' CHECK (rice_prep_flag IN ('cook_two_portions', 'use_chilled_rice', 'noodle_or_porridge')),
  completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (plan_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_meal_plans_date
  ON meal_plans (plan_date, meal_type);

-- 6. Cooking logs & retrospectives
CREATE TABLE IF NOT EXISTS cooking_logs (
  id TEXT PRIMARY KEY,
  recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  recipe_title TEXT NOT NULL,
  meal_plan_id TEXT REFERENCES meal_plans(id) ON DELETE SET NULL,
  cooked_at TEXT NOT NULL,
  rating TEXT NOT NULL CHECK (rating IN ('great', 'ok', 'fail')),
  notes TEXT NOT NULL DEFAULT '',
  consumed_items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cooking_logs_cooked_at
  ON cooking_logs (cooked_at DESC);

CREATE INDEX IF NOT EXISTS idx_cooking_logs_recipe
  ON cooking_logs (recipe_id);

-- 7. AI assistant chat sessions
CREATE TABLE IF NOT EXISTS ai_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  model TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_sessions_updated
  ON ai_sessions (updated_at DESC);

-- 8. AI assistant messages & human-in-the-loop tool proposals
CREATE TABLE IF NOT EXISTS ai_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
  content TEXT NOT NULL DEFAULT '',
  reasoning_content TEXT,
  image_url TEXT,
  model_used TEXT,
  tool_proposals_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_session_created
  ON ai_messages (session_id, created_at ASC);

-- 9. Application key-value settings (e.g., AI relay config override)
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
