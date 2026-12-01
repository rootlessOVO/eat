import type { OpenAiToolDefinition, OpenAiToolParameterSchema } from './openaiClient';

export const READ_ONLY_TOOL_NAMES = ['get_recipe_detail', 'search_recipes'] as const;

export const WRITE_TOOL_NAMES = [
  'upsert_inventory_items',
  'delete_inventory_items',
  'create_recipe',
  'update_recipe',
  'delete_recipe',
  'upsert_meal_plan',
  'upsert_kitchen_memory',
  'upsert_equipment',
] as const;

export type ReadOnlyToolName = (typeof READ_ONLY_TOOL_NAMES)[number];
export type WriteToolName = (typeof WRITE_TOOL_NAMES)[number];
export type AiToolName = ReadOnlyToolName | WriteToolName;

const READ_ONLY_TOOL_SET = new Set<string>(READ_ONLY_TOOL_NAMES);
const WRITE_TOOL_SET = new Set<string>(WRITE_TOOL_NAMES);

export function isWriteTool(name: string): name is WriteToolName {
  return WRITE_TOOL_SET.has(name);
}

export function isReadOnlyTool(name: string): name is ReadOnlyToolName {
  return READ_ONLY_TOOL_SET.has(name);
}

const MEAL_CATEGORY_ENUM = [
  'qiangguo_noodles',
  'steamed_noodles',
  'rice_bowl',
  'fried_rice',
  'tofu_porridge',
  'other',
] as const;

const RECIPE_IMAGE_KEY_ENUM = ['noodles', 'stir_fry', 'tofu_porridge', 'kitchen'] as const;

const COOKING_STEP_PHASE_ENUM = ['prep', 'wok', 'rice_cooker', 'steam', 'plate'] as const;

const RECIPE_INGREDIENT_SCHEMA: OpenAiToolParameterSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: {
      type: 'string',
      description: '食材或核心调料名称（如“普罗旺斯番茄”“五花肉”“鲜湿韭叶面”）',
    },
    amount: {
      type: 'string',
      description: '一人食精准用量（如“1个约220g”“80g切薄片”“1把约150g”）',
    },
    optional: {
      type: 'boolean',
      description: '是否为可选配料，默认 false',
    },
  },
  required: ['name', 'amount'],
};

const COOKING_STEP_SCHEMA: OpenAiToolParameterSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    phase: {
      type: 'string',
      enum: COOKING_STEP_PHASE_ENUM,
      description: '烹饪阶段：prep 备菜、wok 铁锅炒煮、rice_cooker 电饭煲、steam 蒸制、plate 出锅装盘',
    },
    deviceLabel: {
      type: 'string',
      description: '当前步骤使用的设备标签（如“菜板备菜”“苏泊尔32cm铁锅”“小熊电饭煲”）',
    },
    title: {
      type: 'string',
      description: '步骤简短标题',
    },
    detail: {
      type: 'string',
      description: '具体火候、手法、下料时机和防翻车细节',
    },
    durationSeconds: {
      type: 'number',
      minimum: 0,
      description: '该步骤预计耗时（秒）',
    },
    parallelTip: {
      type: 'string',
      description: '可选：本步骤等待期间可并行顺手完成的省力动作',
    },
  },
  required: ['phase', 'deviceLabel', 'title', 'detail', 'durationSeconds'],
};

const RECIPE_FIELDS_PROPERTIES: Record<string, OpenAiToolParameterSchema> = {
  title: {
    type: 'string',
    description: '食谱名称',
  },
  subtitle: {
    type: 'string',
    description: '一句话亮点副标题（如风味特色与省力特点）',
  },
  category: {
    type: 'string',
    enum: MEAL_CATEGORY_ENUM,
    description:
      '食谱分类：qiangguo_noodles 炝锅面、steamed_noodles 蒸面、rice_bowl 盖浇饭、fried_rice 炒饭、tofu_porridge 豆腐/小米粥、other 其他',
  },
  prepMinutes: {
    type: 'number',
    minimum: 0,
    description: '备菜耗时（分钟）',
  },
  cookMinutes: {
    type: 'number',
    minimum: 0,
    description: '开火烹饪耗时（分钟）',
  },
  calories: {
    type: 'number',
    minimum: 0,
    description: '一人食预估热量（千卡）',
  },
  proteinGrams: {
    type: 'number',
    minimum: 0,
    description: '一人食预估蛋白质含量（克）',
  },
  imageKey: {
    type: 'string',
    enum: RECIPE_IMAGE_KEY_ENUM,
    description: '食谱配图主题键：noodles、stir_fry、tofu_porridge、kitchen',
  },
  flavorFormula: {
    type: 'string',
    description: '精准味型与调料比例公式（需符合不加白糖、克制咸鲜微辣等个人口味）',
  },
  sauceDivisionNote: {
    type: 'string',
    description: '特色酱料分工说明（如干果辣椒酱关火点睛、剁椒酱入锅爆香、番茄沙司无糖提浓等）',
  },
  antiFailRule: {
    type: 'string',
    description: '防翻车铁律与关键避坑提醒',
  },
  soloPortionNote: {
    type: 'string',
    description: '一人食分量控制、备菜联动或省力提醒',
  },
  requiredEquipmentNames: {
    type: 'array',
    items: { type: 'string' },
    description: '所需厨具名称列表（优先使用用户已有厨具）',
  },
  requiredIngredients: {
    type: 'array',
    items: RECIPE_INGREDIENT_SCHEMA,
    description: '所需食材清单与一人食用量',
  },
  steps: {
    type: 'array',
    items: COOKING_STEP_SCHEMA,
    description: '按时间顺序排列的烹饪步骤列表',
  },
};

export const ALL_AI_TOOLS: OpenAiToolDefinition[] = [
  // =========================================================================
  // Read-only tools (auto-executed mid-conversation)
  // =========================================================================
  {
    type: 'function',
    function: {
      name: 'get_recipe_detail',
      description:
        '只读查询：根据食谱 ID 获取某道菜的完整烹饪步骤、所需食材、味型公式、酱料分工和防翻车铁律。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          recipeId: {
            type: 'string',
            description: '食谱唯一 ID',
          },
        },
        required: ['recipeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_recipes',
      description:
        '只读查询：按关键词、食谱分类、耗时上限或当前食材可做状态检索食谱库，用于推荐今晚吃什么或查找已有菜谱。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          query: {
            type: 'string',
            description: '搜索关键词（可匹配菜名、食材、味型，如“番茄”“老豆腐”“炒饭”）',
          },
          category: {
            type: 'string',
            enum: MEAL_CATEGORY_ENUM,
            description: '按菜品分类筛选',
          },
          onlyReady: {
            type: 'boolean',
            description: '为 true 时仅返回当前家中已有食材即可直接开做的食谱',
          },
          maxMinutes: {
            type: 'number',
            minimum: 1,
            description: '备菜与烹饪总耗时上限（分钟）',
          },
        },
      },
    },
  },

  // =========================================================================
  // Write tools (Human-in-the-loop confirmation cards before DB mutation)
  // =========================================================================
  {
    type: 'function',
    function: {
      name: 'upsert_inventory_items',
      description:
        '写入提案（需用户确认）：批量新增食材、购物小票入库、扣减或修改份数与余量状态，或将缺货食材加入/移出买菜清单。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          items: {
            type: 'array',
            description: '要新增或更新的食材/调料条目列表',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: {
                  type: 'string',
                  description: '已有食材条目的 ID；修改已有库存时优先填写',
                },
                name: {
                  type: 'string',
                  description: '食材或调料名称',
                },
                category: {
                  type: 'string',
                  enum: ['fresh', 'staple', 'condiment'],
                  description: '食材分类：fresh 生鲜蔬菜肉蛋、staple 主食米面、condiment 调料酱料',
                },
                manageMode: {
                  type: 'string',
                  enum: ['portion', 'status'],
                  description: '库存管理模式：portion 按份数/数量管理、status 按充足/快用完/已用完状态管理',
                },
                quantity: {
                  type: 'number',
                  minimum: 0,
                  description: '当前库存数量或份数',
                },
                unit: {
                  type: 'string',
                  description: '计量单位（如“份”“g”“盒”“袋”“个”“瓶”）',
                },
                stockStatus: {
                  type: 'string',
                  enum: ['plenty', 'low', 'out'],
                  description: '余量状态：plenty 充足、low 快用完、out 已用完',
                },
                storage: {
                  type: 'string',
                  enum: ['fridge', 'freezer', 'pantry'],
                  description: '存放位置：fridge 冷藏、freezer 冷冻、pantry 常温阴凉',
                },
                inStock: {
                  type: 'boolean',
                  description: '当前家中是否有现货',
                },
                onShoppingList: {
                  type: 'boolean',
                  description: '是否放入待买清单',
                },
                shelfLifeDays: {
                  type: 'number',
                  minimum: 1,
                  description: '预计可保存天数（用于生鲜临期提醒）',
                },
                estimatedPrice: {
                  type: 'number',
                  minimum: 0,
                  description: '参考价格（人民币元）',
                },
                spec: {
                  type: 'string',
                  description: '包装或选购规格（如“盒马300g”“切分2顿装”）',
                },
                note: {
                  type: 'string',
                  description: '储存或使用备注',
                },
              },
              required: ['name', 'category'],
            },
          },
          summary: {
            type: 'string',
            description: '给用户确认的简明中文变更摘要（如“盒马小票入库 4 样生鲜并移出买菜清单”）',
          },
        },
        required: ['items', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_inventory_items',
      description: '写入提案（需用户确认）：删除已经彻底消耗、过期丢弃或误录入的食材条目。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ids: {
            type: 'array',
            items: { type: 'string' },
            description: '要删除的食材条目 ID 列表',
          },
          names: {
            type: 'array',
            items: { type: 'string' },
            description: '对应食材名称列表（用于在确认卡片中展示核对）',
          },
          summary: {
            type: 'string',
            description: '给用户确认的删除摘要说明',
          },
        },
        required: ['ids', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_recipe',
      description:
        '写入提案（需用户确认）：新增一道严格符合用户红黑榜禁忌、一人食份量和现有厨具约束的新食谱。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ...RECIPE_FIELDS_PROPERTIES,
          summary: {
            type: 'string',
            description: '给用户确认的新增食谱摘要说明',
          },
        },
        required: [
          'title',
          'subtitle',
          'category',
          'prepMinutes',
          'cookMinutes',
          'calories',
          'proteinGrams',
          'flavorFormula',
          'sauceDivisionNote',
          'antiFailRule',
          'soloPortionNote',
          'requiredIngredients',
          'steps',
          'summary',
        ],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_recipe',
      description:
        '写入提案（需用户确认）：根据做饭复盘反馈，局部微调已有食谱的味型公式、防翻车铁律、酱料分工或步骤细节。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          recipeId: {
            type: 'string',
            description: '要修改的已有食谱 ID',
          },
          patch: {
            type: 'object',
            additionalProperties: false,
            description: '仅包含需要更新的食谱字段',
            properties: RECIPE_FIELDS_PROPERTIES,
          },
          summary: {
            type: 'string',
            description: '给用户确认的修改内容摘要说明',
          },
        },
        required: ['recipeId', 'patch', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_recipe',
      description: '写入提案（需用户确认）：从食谱库中永久删除某道不再需要的食谱。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          recipeId: {
            type: 'string',
            description: '要删除的食谱 ID',
          },
          title: {
            type: 'string',
            description: '食谱标题（用于在确认卡片中清晰展示）',
          },
          summary: {
            type: 'string',
            description: '给用户确认的删除说明',
          },
        },
        required: ['recipeId', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'upsert_meal_plan',
      description:
        '写入提案（需用户确认）：安排或修改一天或多天的饮食排期，支持切换自己做/外食/跳过，以及记录两顿蒸饭接力和食材联动。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          plans: {
            type: 'array',
            description: '要新增或更新的日期排期列表',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                planDate: {
                  type: 'string',
                  description: '排期日期，必须为 YYYY-MM-DD 格式',
                },
                mealType: {
                  type: 'string',
                  enum: ['dinner', 'lunch', 'breakfast'],
                  description: '餐次，默认 dinner（工作日晚餐）',
                },
                mode: {
                  type: 'string',
                  enum: ['cook', 'eat_out', 'skip'],
                  description: '当餐模式：cook 自己做、eat_out 外食/外卖、skip 跳过',
                },
                recipeId: {
                  type: 'string',
                  description: '关联的食谱 ID（mode 为 cook 时优先填写）',
                },
                recipeTitle: {
                  type: 'string',
                  description: '关联食谱名称（便于确认卡片直观展示）',
                },
                focusLabel: {
                  type: 'string',
                  description: '当天排期重点标签（如“临期娃娃菜清仓”“15分钟快手面”）',
                },
                prepChainNote: {
                  type: 'string',
                  description: '跨天食材联动或备菜接力说明（如“今晚多煮一份米饭冷藏供明日炒饭”）',
                },
                ricePrepFlag: {
                  type: 'string',
                  enum: ['cook_two_portions', 'use_chilled_rice', 'noodle_or_porridge'],
                  description: '米饭衔接标记：cook_two_portions 一次蒸两顿、use_chilled_rice 用隔夜冷藏米、noodle_or_porridge 面食或粥不蒸饭',
                },
              },
              required: ['planDate', 'mode'],
            },
          },
          summary: {
            type: 'string',
            description: '给用户确认的排期调整摘要说明',
          },
        },
        required: ['plans', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'upsert_kitchen_memory',
      description:
        '写入提案（需用户确认）：新增或更新个人厨房长期记忆，包括口味偏好、绝对禁忌、酱料分工、防翻车铁律或近期吃腻冷却项。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: {
            type: 'string',
            description: '已有记忆条目 ID；更新已有规则时填写',
          },
          category: {
            type: 'string',
            enum: ['preference', 'taboo', 'sauce_guide', 'iron_rule', 'cooldown'],
            description:
              '记忆分类：preference 口味偏好、taboo 饮食红线禁忌、sauce_guide 酱料分工、iron_rule 防翻车铁律、cooldown 近期吃腻冷却项',
          },
          title: {
            type: 'string',
            description: '简短清晰的记忆标题',
          },
          content: {
            type: 'string',
            description: '完整的规则、偏好或操作细节说明',
          },
          cooldownDays: {
            type: 'number',
            minimum: 1,
            description: '当 category 为 cooldown 时建议冷却不再推荐的天数',
          },
          summary: {
            type: 'string',
            description: '给用户确认的记忆变更摘要说明',
          },
        },
        required: ['category', 'title', 'content', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'upsert_equipment',
      description:
        '写入提案（需用户确认）：新增或更新厨房设备资产、拥有状态（已拥有/待购/闲置）及使用禁令或保养技巧。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: {
            type: 'string',
            description: '已有厨具 ID；更新已有厨具信息时填写',
          },
          name: {
            type: 'string',
            description: '厨具名称（如“苏泊尔32cm铁锅”“空气炸锅”）',
          },
          status: {
            type: 'string',
            enum: ['owned', 'wishlist', 'idle'],
            description: '厨具状态：owned 已拥有、wishlist 待购清单、idle 闲置不用',
          },
          spec: {
            type: 'string',
            description: '型号或容量规格',
          },
          capabilities: {
            type: 'string',
            description: '擅长用途与核心能力',
          },
          restrictions: {
            type: 'string',
            description: '使用禁令或雷区（如“空气炸锅严禁用于解冻生肉”）',
          },
          usageTip: {
            type: 'string',
            description: '日常使用或省力清洗保养技巧',
          },
          summary: {
            type: 'string',
            description: '给用户确认的厨具变更摘要说明',
          },
        },
        required: ['name', 'status', 'summary'],
      },
    },
  },
];
