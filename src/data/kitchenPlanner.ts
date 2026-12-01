export type ItemCategory = 'tool' | 'condiment' | 'staple' | 'fresh';
export type PriorityTier = 'owned' | 'tier1_must' | 'tier2_upgrade' | 'tier3_pantry';
export type MealCategory =
  | 'qiangguo_noodles'
  | 'steamed_noodles'
  | 'rice_bowl'
  | 'fried_rice'
  | 'tofu_porridge';
export type RecipeImageKey = 'noodles' | 'stir_fry' | 'tofu_porridge' | 'kitchen';

export interface KitchenItem {
  id: string;
  name: string;
  category: ItemCategory;
  priority: PriorityTier;
  owned: boolean;
  estimatedPrice: number; // RMB
  spec: string;
  reason: string;
  usageTip: string;
}

export interface CookingStep {
  id: string;
  phase: 'prep' | 'wok' | 'rice_cooker' | 'steam' | 'plate';
  deviceLabel: string;
  title: string;
  detail: string;
  durationSeconds: number;
  parallelTip?: string;
}

export interface Recipe {
  id: string;
  title: string;
  subtitle: string;
  category: MealCategory;
  isFeaturedTonight?: boolean;
  isFreshRotation?: boolean;
  prepMinutes: number;
  cookMinutes: number;
  calories: number;
  proteinGrams: number;
  imageKey: RecipeImageKey;
  coreEquipmentIds: string[];
  existingCondimentIds: string[];
  requiredAdditionIds: string[];
  flavorFormula: string;
  sauceDivisionNote: string;
  antiFailRule: string;
  soloPortionNote: string;
  steps: CookingStep[];
}

export interface DayPlan {
  dayIndex: number;
  dayName: string;
  focusLabel: string;
  dinnerId: string;
  prepChainNote: string;
  ricePrepFlag: 'cook_two_portions' | 'use_chilled_rice' | 'noodle_or_porridge';
}

export interface SpecialtySauceGuide {
  id: string;
  name: string;
  storage: string;
  role: string;
  ironRule: string;
  bestFor: string;
}

export interface IronRule {
  id: string;
  number: string;
  title: string;
  lessonSource: string;
  ruleDetail: string;
}

export const KITCHEN_PREFERENCES = {
  scenario: '工作日晚上自己做饭，一顿只做一个硬菜或一碗面，省力不折腾',
  likes: [
    '鲜湿韭叶面炝锅面（河南无糖茄汁 / 白萝卜虾粉）',
    '热米饭盖浇饭 & 干爽粒粒分明控蛋炒饭',
    '清爽不油的机制鲜细圆面蒸面',
    '外焦里嫩的虎皮煎老豆腐 & 简单纯粹黄小米粥',
    '中式家常咸鲜、酱香、微辣，调料克制精准'
  ],
  taboos: [
    '严禁煎蛋 / 荷包蛋（煮面改用云朵蛋花、蓬松大块炒蛋或不放蛋）',
    '不推荐炸物 / 空气炸锅烤肉油炸口感（更严禁空气炸锅解冻生肉）',
    '不喜欢酸口（拒绝酸菜、泡菜、重醋酸辣口）',
    '不喜欢发甜与多余白糖（普罗旺斯番茄+番茄沙司严禁再加白糖）',
    '不推机器绞肉糜（咬感远不如五花肉香）',
    '避开已吃腻菜：普通五花肉烧土豆、五花肉炒辣椒，本轮优先换新搭配',
    '拒绝传统重油酱色卤面，蒸面必须干爽清爽不油'
  ]
};

export const THREE_SAUCES_GUIDE: SpecialtySauceGuide[] = [
  {
    id: 'sauce_family_nut_chili',
    name: '家传干果香酥辣椒酱（2罐）',
    storage: '塑料八角罐双层内盖：1罐冷藏现吃 / 1罐冷冻备存',
    role: '出锅点睛增香 · 花生瓜子芝麻香酥微辣',
    ironRule: '里面干果与辣椒已是熟的，绝不早下热锅猛炒（必黑苦）！务必在关火瞬间或装碗后舀入拌匀，用完立刻盖回透明内盖防潮锁脆。',
    bestFor: '味千虾粉炒饭装盘拌香、虎皮煎老豆腐点蘸、清爽蒸面与小米粥佐餐'
  },
  {
    id: 'sauce_duojiao',
    name: '川娃子蒜蓉剁椒酱（240g）',
    storage: '开封后冷藏保存',
    role: '含水湿酱 · 耐煮耐爆香 · 红油蒜辣底味',
    ironRule: '适合在汤面炝锅、煎老豆腐收汁或焖菜中提鲜辣底味；做干爽炒饭时少放或不放，避免带入多余水分影响粒粒分明。',
    bestFor: '白萝卜五花肉炝锅面、葱烧剁椒虎皮老豆腐、口蘑娃娃菜微辣提底'
  },
  {
    id: 'sauce_tomato_ketchup',
    name: '盒马番茄沙司（320g 挤挤装）',
    storage: '开封后冷藏保存',
    role: '提色提浓 · 自带约25%甜度',
    ironRule: '搭配普罗旺斯鲜番茄炒出沙时只需挤半勺~1勺提浓提色，严禁再额外加一粒白糖，否则必发甜腻口！',
    bestFor: '河南无糖茄汁云朵蛋花炝锅韭叶面、郑州夜市蓬松炒蛋茄汁面'
  }
];

export const IRON_RULES: IronRule[] = [
  {
    id: 'rule_fried_rice',
    number: '01',
    title: '炒饭控蛋与干爽铁律',
    lessonSource: '复盘：3颗蛋炒不干、冷饭结块',
    ruleDetail: '200g冷米饭最多用1.5–2颗蛋（绝不用3颗，蛋清含水88%会锁死锅温）；冷饭只拌1颗纯蛋黄+半小勺菜籽油（蛋清绝不进冷饭）；先热油将蛋炒至焦边起泡盛出；电饭煲煮好饭立刻挑松晾10分钟拌半小勺油敞口冷藏。'
  },
  {
    id: 'rule_scallion_garlic',
    number: '02',
    title: '葱蒜 5–10 秒防糊锅铁律',
    lessonSource: '复盘：热锅炒五花肉后糊葱蒜',
    ruleDetail: '小香葱极细嫩，蒜去芯切绿豆大粗粒；60g少量五花肉直接倒足底油，别干等出油也别提前淋生抽；肉变色后下葱蒜只爆5–10秒，立刻倒干米饭或滚开水“物理降温灭火”。'
  },
  {
    id: 'rule_thaw_meat',
    number: '03',
    title: '严禁空气炸锅解冻生肉',
    lessonSource: '复盘：空气炸锅解冻变灰硬流油',
    ruleDetail: '生冻五花肉绝对不能进空气炸锅解冻！正确手法：隔保鲜袋泡自来水或30°C微温水5–8分钟，泡至外软内微硬（半解冻）时最好切均匀薄片。'
  },
  {
    id: 'rule_chili_hands',
    number: '04',
    title: '切辣椒防辣手 & 应急止痛',
    lessonSource: '复盘：切小米椒/螺丝椒辣手',
    ruleDetail: '切红小米椒等辣椒时左手务必套保鲜袋。若不慎辣手严禁热水冲！先干手抹半勺菜籽油揉搓40秒溶解辣椒素，再挤洗洁精干搓乳化，最后冲冷水。'
  },
  {
    id: 'rule_tofu_pork',
    number: '05',
    title: '虎皮煎老豆腐不泡塌原则',
    lessonSource: '复盘：大量肉+淀粉水久焖塌皮',
    ruleDetail: '老豆腐的灵魂是金黄焦壳！不要拿大量五花肉加半碗淀粉水久焖；要么纯煎老豆腐，要么仅用40g五花肉（3–4片）煸脆引猪油干煎，少水收干绝不勾芡。'
  },
  {
    id: 'rule_steamed_noodles',
    number: '06',
    title: '清爽不油机制蒸面原则',
    lessonSource: '拒绝重油酱色卤面',
    ruleDetail: '必须买扑粉机制鲜细圆面（绝不用宽湿韭叶面或干挂面）；仅用半小勺菜籽油抓抖蓬松，锅底架筷或垫扎孔硅油纸防冷凝水泡糊，水大开蒸8分钟（第4分钟挑散一次），配温开水泄开的蒜香生抽汁或少油菜汤轻焖2分钟。'
  },
  {
    id: 'rule_shrimp_powder',
    number: '07',
    title: '虾皮空锅干焙 = 自制味千虾粉',
    lessonSource: '调料克制却鲜味爆表秘诀',
    ruleDetail: '抓1小把干虾皮，无油空锅最小火干焙30秒至金黄酥香，倒在案板上用菜刀面压成细碎虾粉，炒饭或白萝卜炝锅面放1勺瞬间鲜过味精，还不抢味。'
  }
];

export const INITIAL_KITCHEN_ITEMS: KitchenItem[] = [
  // === 现有 5 件主力厨具（无微波炉）===
  {
    id: 'gas_stove',
    name: '燃气灶',
    category: 'tool',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '主力明火热源',
    reason: '猛火快炒五花肉、葱蒜5秒爆香、滚汤炝锅韭叶面与干爽炒饭的核心优势。',
    usageTip: '炒饭收尾沿热锅边淋生抽激香，立刻关火保持干爽锅气。'
  },
  {
    id: 'wok',
    name: '炒锅',
    category: 'tool',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '主力全能锅具',
    reason: '干煎虎皮老豆腐、炝锅鲜湿面、架筷/硅油纸清爽蒸面、一锅熬纯小米粥全靠它。',
    usageTip: '空锅最小火30秒干焙虾皮压碎即可自制鲜香虾粉。'
  },
  {
    id: 'mini_rice_cooker',
    name: '迷你电饭煲',
    category: 'tool',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '主力焖饭机（可一次焖2人份）',
    reason: '实现“今晚热米饭盖浇饭 + 明晚粒粒分明控蛋炒饭”的核心衔接神器。',
    usageTip: '最后10分钟糊化焖饭阶段绝不提前断电；出锅立刻挑松晾10分钟拌半小勺菜籽油敞口冷藏。'
  },
  {
    id: 'air_fryer',
    name: '空气炸锅（仅辅助 · 严禁解冻生肉）',
    category: 'tool',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '辅助设备（无微波炉）',
    reason: '已明确不喜欢炸物口感，仅留作偶尔复热干粮，不作为主菜炸肉工具。',
    usageTip: '铁律：严禁用来解冻生冻五花肉（会把外层吹灰硬、猪油流干），冻肉必须隔袋泡温水！'
  },
  {
    id: 'knife',
    name: '菜刀',
    category: 'tool',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '主力切配',
    reason: '半解冻五花肉切片、蒜米切绿豆粗粒、刀面压碎干焙虾皮。',
    usageTip: '切红小米椒时左手务必套保鲜袋防辣手。'
  },

  // === 现有真实调料与三大灵魂酱料 ===
  {
    id: 'rapeseed_oil',
    name: '益海嘉里四川风味一级压榨菜籽油',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '主力炒菜油（另备少量橄榄油）',
    reason: '自带川香锅气，烟点高，炒五花肉、煎老豆腐、干爽炒饭与拌冷饭防粘全靠它。',
    usageTip: '冷米饭冷藏前滴半小勺拌匀，次日炒饭绝不结块。'
  },
  {
    id: 'basic_seasonings',
    name: '基础咸鲜组（生抽 + 薄盐蚝油 + 盐 + 白胡椒粉 + 玉米淀粉）',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '克制精准调味核心（另备存油醋汁）',
    reason: '支撑纯正中式家常咸鲜、酱香微辣，不堆砌杂酱、不发甜、不偏酸。',
    usageTip: '炒肉前段先不淋生抽防锅底发黑分不清糊没糊；勾芡只用极少水淀粉或不勾芡。'
  },
  {
    id: 'dried_shrimp',
    name: '干虾皮（自制味千虾粉原料）',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '干货天然增鲜神器',
    reason: '空锅小火干焙30秒刀面压碎，做成日式味千风“虾粉”，炒饭炝锅面鲜香倍增。',
    usageTip: '干焙时用最小火不断拨动，微黄飘香立刻倒出切勿焙焦。'
  },
  {
    id: 'aromatics_fresh',
    name: '常备小料（免剥净蒜米 + 小香葱 + 红小米椒）',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '中式爆香基础三件套',
    reason: '免剥净蒜米极省下班切配时间；小香葱点睛提鲜，红小米椒补清爽微辣。',
    usageTip: '铁律：热锅炒完肉后葱蒜只爆5–10秒立刻倒饭或冲开水降温防糊！'
  },
  {
    id: 'family_nut_chili',
    name: '家传干果香酥辣椒酱（2罐：1冷藏 / 1冷冻）',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '干辣椒+花生+瓜子+白芝麻 · 双层内盖',
    reason: '香酥不油腻的镇宅宝藏酱！拌炒饭、蘸煎豆腐、配小米粥一绝。',
    usageTip: '严禁早下热锅猛炒！务必关火或装碗后舀入，挖完盖紧透明内盖防潮锁脆。'
  },
  {
    id: 'duojiao_sauce',
    name: '川娃子蒜蓉剁椒酱（240g 冷藏）',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '耐煮含水湿酱 · 红油蒜辣底味',
    reason: '负责炝锅汤底、葱烧老豆腐、焖菜提鲜辣底味，与家传干果辣酱完美错峰。',
    usageTip: '纯干爽炒饭少放或不放，避免带入多余水汽。'
  },
  {
    id: 'hema_tomato_sauce',
    name: '盒马番茄沙司（320g 挤挤装 · 冷藏）',
    category: 'condiment',
    priority: 'owned',
    owned: true,
    estimatedPrice: 0,
    spec: '含糖约25% · 茄汁提色提浓',
    reason: '配普罗旺斯鲜番茄炒出沙，只需半勺~1勺即成浓郁河南茄汁面汤底。',
    usageTip: '绝对禁令：沙司与普罗旺斯番茄本身甜度足够，严禁再加任何白糖！'
  },

  // === 本轮换新菜单 · 建议采购清单（避开土豆烧肉 & 辣椒炒肉）===
  {
    id: 'buy_pork_belly',
    name: '带皮鲜五花肉（拒买机器肉糜）',
    category: 'fresh',
    priority: 'tier1_must',
    owned: false,
    estimatedPrice: 24,
    spec: '约 400g（回家分装4小份：3份110g + 1份40g引油煎豆腐）',
    reason: '比机器绞肉糜更有咬感油香，400g恰好支撑本周木须肉、豆角蒸面、蒜苗炒肉与干煎老豆腐引油。',
    usageTip: '平铺压扁冷冻，吃前隔保鲜袋泡30°C微温水5–8分钟至半解冻最易切薄片！'
  },
  {
    id: 'buy_fresh_noodles_duo',
    name: '双款鲜面组合（盒马鲜韭叶面 + 扑粉机制鲜细圆面）',
    category: 'staple',
    priority: 'tier1_must',
    owned: false,
    estimatedPrice: 12,
    spec: '韭叶面 200g（炝锅面） + 扑粉鲜细圆面 200g（清爽蒸面）',
    reason: '精准匹配两类最爱面食：韭叶面挂茄汁汤极爽滑，机制扑粉细圆面蒸出来干爽弹牙绝不粘坨。',
    usageTip: '蒸面千万别买宽湿韭叶面，也别用干挂面！'
  },
  {
    id: 'buy_provence_tomato_beans',
    name: '普罗旺斯番茄 (2–3颗) + 新鲜四季豆/长豆角 (250g)',
    category: 'fresh',
    priority: 'tier1_must',
    owned: false,
    estimatedPrice: 16,
    spec: '番茄做无糖茄汁炝锅面 · 豆角做清爽蒸面',
    reason: '普罗旺斯番茄自然沙甜出汁极快；新鲜豆角是彻底告别“土豆烧肉/辣椒炒肉”的清爽新搭档。',
    usageTip: '豆角切3cm斜段务必焖透断生，配五花肉极香且不油腻。'
  },
  {
    id: 'buy_muxu_pack',
    name: '木须肉换新组（干黑木耳1小袋 + 黄瓜1根 + 鸡蛋6–10枚）',
    category: 'fresh',
    priority: 'tier2_upgrade',
    owned: false,
    estimatedPrice: 15,
    spec: '够做木须肉盖饭 + 2次控蛋炒饭 + 茄汁云朵蛋花面',
    reason: '下班12分钟一锅出荤素蛋全齐的经典京味咸鲜盖浇饭，鸡蛋只做大块焦边炒蛋、云朵蛋花和蛋黄拌饭（绝不煎荷包蛋）。',
    usageTip: '干木耳只需温水泡发1小撮（约10g），泡多易剩。'
  },
  {
    id: 'buy_fresh_rotation_veg',
    name: '换新时蔬任选2样（蒜苗/香芹/蒜黄/白萝卜/口蘑/娃娃菜/豆腐皮）',
    category: 'fresh',
    priority: 'tier2_upgrade',
    owned: false,
    estimatedPrice: 14,
    spec: '每次只挑2样（每样约200–250g），绝不囤烂菜',
    reason: '全面替换已吃腻的土豆和辣椒：蒜苗配豆腐皮、香芹配蒜黄、白萝卜丝配虾粉炝锅面、口蘑配娃娃菜鲜汁，顿顿有新意。',
    usageTip: '蒜苗和香芹耐放4–5天，娃娃菜和口蘑前2–3天优先吃。'
  },
  {
    id: 'buy_tofu_millet',
    name: '老豆腐 (1盒380g) + 黄小米 (小袋400g)',
    category: 'staple',
    priority: 'tier3_pantry',
    owned: false,
    estimatedPrice: 12,
    spec: '半盒老豆腐配40g五花肉干煎 + 纯粹金黄黄小米粥',
    reason: '周五晚间最治愈的轻负担收尾：外焦里嫩的虎皮煎老豆腐配纯粹米油小米粥，零勾芡不塌皮。',
    usageTip: '吃剩的半盒老豆腐泡凉白开冷藏，次日即可再煎一盘。'
  }
];

export const SOLO_RECIPES: Recipe[] = [
  // ============================================================================
  // 1. 鲜湿炝锅面系列（3款：无煎蛋、无白糖、鲜韭叶面）
  // ============================================================================
  {
    id: 'dish_henan_tomato_noodles',
    title: '河南无糖茄汁云朵蛋花炝锅鲜韭叶面',
    subtitle: '今晚主推 · 普罗旺斯番茄自然沙甜 · 严禁加白糖 · 嫩滑云朵蛋花（零煎蛋）',
    category: 'qiangguo_noodles',
    isFeaturedTonight: true,
    isFreshRotation: false,
    prepMinutes: 4,
    cookMinutes: 9,
    calories: 520,
    proteinGrams: 19,
    imageKey: 'noodles',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'hema_tomato_sauce'],
    requiredAdditionIds: ['buy_fresh_noodles_duo', 'buy_provence_tomato_beans', 'buy_muxu_pack'],
    flavorFormula: '精准咸鲜茄汁：普罗旺斯番茄2颗 + 盒马番茄沙司半勺（严禁加白糖！）+ 生抽1勺 + 盐半小勺 + 白胡椒粉两抖',
    sauceDivisionNote: '盒马番茄沙司只挤半勺提色提浓；出锅若想加微辣香酥，关火盛碗后可舀半勺家传干果辣椒酱。',
    antiFailRule: '【零糖+不煎蛋+防糊葱蒜】绝不放白糖、不煎荷包蛋！葱白与绿豆粗蒜粒只爆5–8秒立刻下番茄出汁降温。',
    soloPortionNote: '180g盒马鲜韭叶面下进滚沸的沙甜茄汁汤里，挂汁能力吊打干挂面，关火淋入嫩滑云朵蛋花，一碗下班幸福感拉满。',
    steps: [
      {
        id: 'htn_1',
        phase: 'prep',
        deviceLabel: '菜刀切配',
        title: '普罗旺斯番茄切小丁，蒜切绿豆粗粒，打散1颗鸡蛋',
        detail: '2颗普罗旺斯番茄去蒂切小丁（切小极易出沙）；2瓣免剥蒜去芯切绿豆大粗粒，切少许葱白与翠绿葱花分开；1颗鸡蛋加几滴温水打散备用（做云朵蛋花）。',
        durationSeconds: 180
      },
      {
        id: 'htn_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '葱白粗蒜爆香5秒，下番茄丁炒出浓沙，加半勺番茄沙司（严禁放糖）',
        detail: '炒锅下1勺四川菜籽油，中小火下葱白和粗蒜粒爆香5–8秒（切勿炒糊），立刻倒番茄丁+一小撮盐按压翻炒90秒出沙，挤入半勺盒马番茄沙司、1勺生抽炒匀提色。',
        durationSeconds: 150,
        parallelTip: '盐提前放进番茄里能瞬间杀出浓汁，完全不需要加白糖！'
      },
      {
        id: 'htn_3',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '冲入550ml滚开水煮沸，下鲜韭叶面煮2分钟',
        detail: '倒入550ml滚开水大火煮沸1分钟熬出红亮茄汁汤，抖散下入180g鲜湿韭叶面，中火煮约2分钟至八九分熟。',
        durationSeconds: 180
      },
      {
        id: 'htn_4',
        phase: 'plate',
        deviceLabel: '云朵蛋花出锅',
        title: '转最小火绕圈淋入蛋液成云朵蛋花，撒白胡椒粉与小香葱',
        detail: '转最小火让汤面保持微沸不翻滚，绕圈细流淋入蛋液，静置8秒定型成大片嫩滑云朵蛋花，撒白胡椒粉和小香葱盛出。',
        durationSeconds: 60
      }
    ]
  },
  {
    id: 'dish_henan_scrambled_egg_tomato_noodles',
    title: '郑州夜市风·蓬松多孔炒蛋吸汁无糖茄汁韭叶面',
    subtitle: '热油先炒出金黄多孔大块炒蛋，每一口鸡蛋都吸饱无糖沙甜番茄汤',
    category: 'qiangguo_noodles',
    isFeaturedTonight: false,
    isFreshRotation: false,
    prepMinutes: 4,
    cookMinutes: 10,
    calories: 560,
    proteinGrams: 24,
    imageKey: 'noodles',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'hema_tomato_sauce'],
    requiredAdditionIds: ['buy_fresh_noodles_duo', 'buy_provence_tomato_beans', 'buy_muxu_pack'],
    flavorFormula: '夜市浓汤底：热油蓬松大块炒蛋(2枚) + 普罗旺斯番茄2颗 + 盒马番茄沙司1勺（绝不加糖）+ 生抽1勺 + 盐',
    sauceDivisionNote: '喜微辣可加半勺川娃子蒜蓉剁椒同炒番茄；或盛碗后撒少量生蒜末冲汤提香（郑州经典吃法）。',
    antiFailRule: '【蓬松炒蛋代替煎蛋】油烧至微微冒青烟再下蛋液，5秒鼓起多孔大泡立刻盛出，煮汤时像海绵一样疯狂吸汁！',
    soloPortionNote: '不想吃滑溜蛋花时，换这款“大块多孔炒蛋”版本，饱腹感和咀嚼香度直接翻倍。',
    steps: [
      {
        id: 'hse_1',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '热油快炒2颗打散鸡蛋成金黄多孔大块盛出',
        detail: '锅中倒1.5勺菜籽油烧热至微微冒烟，倒入2颗打散的蛋液，待底部迅速鼓起焦香大泡后划成大块盛出备用。',
        durationSeconds: 90
      },
      {
        id: 'hse_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '葱蒜5秒爆香，炒化普罗旺斯番茄+1勺番茄沙司（无糖）',
        detail: '锅底留油，下葱白粗蒜爆香5秒，下番茄丁和少许盐炒出浓汁，挤入1勺盒马番茄沙司、1勺生抽翻炒出红油。',
        durationSeconds: 150
      },
      {
        id: 'hse_3',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '倒开水回锅大块炒蛋同煮1分钟，下鲜韭叶面出锅',
        detail: '冲入550ml开水，倒回大块炒蛋煮1分钟让蛋孔吸满浓汤，下入鲜韭叶面煮2分钟，出锅撒白胡椒粉和翠绿小香葱（碗底可放少许生蒜末一冲即香）。',
        durationSeconds: 210
      }
    ]
  },
  {
    id: 'dish_wuhua_radish_jiuyemian',
    title: '白萝卜丝五花肉虾粉炝锅鲜韭叶面（换新招牌）',
    subtitle: '换新冬日暖汤面 · 空锅焙碎自制味千虾粉 + 五花肉煸香 + 白萝卜清甜解腻',
    category: 'qiangguo_noodles',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 5,
    cookMinutes: 10,
    calories: 570,
    proteinGrams: 24,
    imageKey: 'noodles',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'dried_shrimp', 'aromatics_fresh', 'duojiao_sauce'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_fresh_noodles_duo', 'buy_fresh_rotation_veg'],
    flavorFormula: '鲜甜海陆汤底：五花肉80g + 自制干焙虾粉1勺 + 白萝卜丝180g + 生抽1勺 + 白胡椒粉足量（可选半勺蒜蓉剁椒）',
    sauceDivisionNote: '想要清鲜原汤就不放辣；想要微辣红汤就在炝锅时加半勺川娃子蒜蓉剁椒同炒。',
    antiFailRule: '【防糊葱蒜+自制虾粉】五花肉炒变色再下蒜葱只爆5秒立刻倒白萝卜丝和滚水；虾皮提前空锅小火焙30秒压碎。',
    soloPortionNote: '彻底跳出土豆和辣椒，用白萝卜的清甜中和五花肉油香，配合自制虾粉，汤头鲜得连底都能喝干！',
    steps: [
      {
        id: 'wrj_1',
        phase: 'prep',
        deviceLabel: '焙虾粉+切配',
        title: '空锅30秒焙碎虾皮成虾粉，切半解冻五花肉薄片与白萝卜粗丝',
        detail: '抓1小把干虾皮，无油炒锅最小火焙30秒至金黄飘香，倒案板用刀面压碎成虾粉；温水半解冻的五花肉80g切薄片，白萝卜切粗丝。',
        durationSeconds: 180
      },
      {
        id: 'wrj_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '足底油煸炒五花肉微焦，5秒爆葱蒜下萝卜丝与虾粉冲滚水',
        detail: '锅下1勺菜籽油炒香五花肉片至微黄（先不放生抽），下蒜粒葱白（及可选半勺剁椒）只爆5秒，立刻下白萝卜丝和自制虾粉翻炒20秒，冲入550ml滚开水！',
        durationSeconds: 180
      },
      {
        id: 'wrj_3',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '中火煮3分钟出奶白鲜汤，下鲜韭叶面煮2分钟撒胡椒粉',
        detail: '加1勺生抽、半小勺盐，中火滚煮3分钟把萝卜煮至半透明软甜，下入鲜韭叶面煮2分钟，撒足量白胡椒粉与小香葱出锅。',
        durationSeconds: 300
      }
    ]
  },

  // ============================================================================
  // 2. 清爽不油蒸面系列（2款：扑粉机制鲜细圆面、干爽不油腻）
  // ============================================================================
  {
    id: 'dish_steamed_beans_pork_noodles',
    title: '豆角五花肉清爽不油蒸鲜细面',
    subtitle: '今晚主推 · 告别重油卤面 · 扑粉机制鲜细圆面干爽弹牙 · 豆角清香解腻',
    category: 'steamed_noodles',
    isFeaturedTonight: true,
    isFreshRotation: true,
    prepMinutes: 6,
    cookMinutes: 14,
    calories: 590,
    proteinGrams: 25,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_fresh_noodles_duo', 'buy_provence_tomato_beans'],
    flavorFormula: '清爽咸鲜蒸面汁：生抽1.5勺 + 薄盐蚝油半勺 + 白胡椒粉 + 蒜末半勺 + 温开水3勺泄开（零重油老抽）',
    sauceDivisionNote: '绝对不要传统重油酱色老抽卤！盛盘后可按喜好舀半勺家传干果香酥辣椒酱干拌，满口花生芝麻焦香。',
    antiFailRule: '【清爽蒸面铁律】只买扑粉机制鲜细圆面（绝不用宽湿韭叶面）；只用半小勺菜籽油抓抖；垫扎孔硅油纸水开蒸8分钟（第4分钟挑散一次）。',
    soloPortionNote: '吃腻了汤面和重油卤面？这套“半勺油+8分钟分步蒸+少油菜汤轻焖2分钟”的清爽蒸面，根根分明不糊手！',
    steps: [
      {
        id: 'sbp_1',
        phase: 'steam',
        deviceLabel: '炒锅清蒸面条',
        title: '160g机制鲜细圆面加半小勺油抓抖蓬松，水大开蒸8分钟（第4分钟挑散）',
        detail: '扑粉机制鲜细圆面淋半小勺四川菜籽油轻轻抓抖蓬松；炒锅架筷子或蒸架垫扎孔硅油纸（防冷凝水泡糊），水大开上锅蒸8分钟，第4分钟开盖用筷子挑散一次，蒸好取出摊松。',
        durationSeconds: 480,
        parallelTip: '蒸面这8分钟正好把半解冻的90g五花肉切薄片、180g豆角切斜段、免剥蒜切粗粒。'
      },
      {
        id: 'sbp_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '炒香五花肉与豆角，加水焖5分钟至豆角断生留小半碗清亮菜汤',
        detail: '擦干炒锅下1勺菜籽油，煸炒五花肉片变色，下粗蒜粒爆5秒立刻倒豆角大火炒1分钟至翠绿，加1.5勺生抽、半勺薄盐蚝油、一小碗清水，加盖中火焖5分钟确保豆角完全熟透（留小半碗清爽菜汤）。',
        durationSeconds: 360
      },
      {
        id: 'sbp_3',
        phase: 'plate',
        deviceLabel: '2分钟轻焖收干',
        title: '铺入蒸好的细圆面加盖轻焖2分钟，挑松拌匀装盘',
        detail: '把蒸好的鲜细圆面蓬松铺在豆角肉片上，转小火加盖轻焖2分钟让面条吸干清爽肉菜汁，关火用筷子上下挑拌均匀，撒小香葱和剩余生蒜末；装盘后可舀半勺家传干果香酥辣椒酱。',
        durationSeconds: 150
      }
    ]
  },
  {
    id: 'dish_steamed_celery_garlic_noodles',
    title: '香芹五花肉蒜香生抽清爽蒸细面',
    subtitle: '香芹清脆爽口 + 温水泄开蒜香生抽汁 · 15分钟零油腻快手蒸面',
    category: 'steamed_noodles',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 5,
    cookMinutes: 12,
    calories: 550,
    proteinGrams: 23,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_fresh_noodles_duo', 'buy_fresh_rotation_veg'],
    flavorFormula: '蒜香清润汁：生抽1.5勺 + 薄盐蚝油半勺 + 温开水3勺泄开 + 现拍蒜末 + 白胡椒粉',
    sauceDivisionNote: '用温开水把生抽蚝油泄开淋面，色泽清亮不死咸；关火盛盘配半勺家传干果香酥辣椒酱。',
    antiFailRule: '【防塌防粘】香芹极易熟，只需大火快炒40秒保留清脆口感，面条单独蒸8分钟后再下锅快速拌匀。',
    soloPortionNote: '香芹自带清香极度解腻，比传统卤面清爽十倍，下班吃完肠胃毫无负担。',
    steps: [
      {
        id: 'scg_1',
        phase: 'steam',
        deviceLabel: '炒锅清蒸面条',
        title: '机制鲜细圆面抓半小勺油，水开蒸8分钟（中途挑散一次）',
        detail: '160g扑粉鲜细圆面拌半小勺菜籽油抓散，架筷垫扎孔硅油纸水开蒸8分钟，第4分钟挑散，取出抖松备用。',
        durationSeconds: 480
      },
      {
        id: 'scg_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '煸香五花肉片，大火40秒快炒香芹段',
        detail: '炒锅下1勺菜籽油炒五花肉80g至微黄，下粗蒜粒爆5秒，倒200g斜切香芹段大火翻炒40秒至翠绿断生。',
        durationSeconds: 150
      },
      {
        id: 'scg_3',
        phase: 'plate',
        deviceLabel: '淋汁抖拌',
        title: '下蒸面淋入温水泄开的蒜香生抽汁，中火抖匀出锅',
        detail: '倒入蒸好的细圆面，沿锅均匀淋入调好的蒜香生抽温水汁，中火用筷子快速挑拌40秒至汤汁收干爽利即可装盘，按喜好加半勺家传干果辣椒酱。',
        durationSeconds: 90
      }
    ]
  },

  // ============================================================================
  // 3. 换新盖浇饭 / 硬菜系列（4款：全部避开吃腻的土豆烧肉 & 辣椒炒肉！）
  // ============================================================================
  {
    id: 'dish_muxu_pork_rice',
    title: '老北京家常木须肉盖浇饭（换新首推）',
    subtitle: '今晚主推 · 避开土豆辣椒 · 五花肉+大块焦边炒蛋+黑木耳+脆黄瓜一锅齐',
    category: 'rice_bowl',
    isFeaturedTonight: true,
    isFreshRotation: true,
    prepMinutes: 6,
    cookMinutes: 8,
    calories: 620,
    proteinGrams: 31,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'mini_rice_cooker', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_muxu_pack'],
    flavorFormula: '纯正京味咸鲜：生抽1.5勺 + 薄盐蚝油半勺 + 食盐少许 + 白胡椒粉（不放糖、不放醋、不勾重芡）',
    sauceDivisionNote: '本菜主打鲜香原味，不放剁椒或酸口调料；爱吃微辣可在米饭边放半勺家传干果香酥辣椒酱佐餐。',
    antiFailRule: '【一次焖2份饭+炒蛋蓬松】迷你电饭煲焖2份饭（留1份晾10分钟拌半小勺油敞口冷藏备明晚炒饭）；2颗蛋热油先炒出焦香大块盛出。',
    soloPortionNote: '下班“一人一菜”的教科书级硬菜：肉、蛋、菌菇、鲜蔬一盘全有，咸鲜下饭且彻底换掉吃腻的老组合！',
    steps: [
      {
        id: 'mxr_1',
        phase: 'rice_cooker',
        deviceLabel: '迷你电饭煲',
        title: '提前焖2人份米饭（最后10分钟糊化阶段勿断电）',
        detail: '迷你电饭煲焖2人份米饭；煮好后立刻挑松，盛1份配菜吃，另1份敞口晾10分钟滴半小勺菜籽油拌匀敞口冷藏，明晚直接做干爽味千虾粉炒饭！',
        durationSeconds: 180,
        parallelTip: '焖饭期间泡发1小撮干黑木耳（约10g）、半根黄瓜切菱形片、半解冻五花肉100g切薄片。'
      },
      {
        id: 'mxr_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '热油先把2颗鸡蛋炒成金黄焦边大块盛出',
        detail: '炒锅下1勺菜籽油烧热，倒入打散的2颗鸡蛋，待底部起焦香大泡迅速划成大块盛出备用。',
        durationSeconds: 90
      },
      {
        id: 'mxr_3',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '煸炒五花肉片，5秒爆葱蒜，猛火合炒木耳、黄瓜与大块鸡蛋',
        detail: '锅补半勺油煸炒五花肉片至微卷变色，下葱白粗蒜爆香5秒，立刻倒入沥干的黑木耳和黄瓜片大火翻炒45秒；倒回炒蛋，沿锅边淋1.5勺生抽、半勺薄盐蚝油、少许盐和白胡椒粉，猛火翻匀20秒立刻盖在热米饭上！',
        durationSeconds: 180
      }
    ]
  },
  {
    id: 'dish_tofuskin_garlicbolt_pork_dual',
    title: '蒜苗/京葱爆炒五花肉豆腐皮（盖饭/面码双吃）',
    subtitle: '换新下饭硬菜 · 豆腐皮吸饱五花肉脂香 + 蒜苗清香扑鼻',
    category: 'rice_bowl',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 5,
    cookMinutes: 8,
    calories: 600,
    proteinGrams: 32,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'mini_rice_cooker', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'duojiao_sauce'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_fresh_rotation_veg'],
    flavorFormula: '农家酱香咸鲜：生抽1.5勺 + 薄盐蚝油半勺 + 川娃子蒜蓉剁椒半勺（微辣提香）+ 清水3勺焖香',
    sauceDivisionNote: '川娃子蒜蓉剁椒耐爆香，配五花肉和豆腐皮极其入味；出锅不勾糊芡。',
    antiFailRule: '【防糊葱蒜+分次下蒜苗】蒜苗白和蒜苗叶分开切！肉炒变色下蒜苗白爆8秒立刻下豆腐皮和3勺水焖1分钟，最后关火前15秒放翠绿蒜苗叶。',
    soloPortionNote: '盖在热米饭上是顶配盖浇饭，换成煮熟的鲜韭叶面就是面馆级现炒码子面！',
    steps: [
      {
        id: 'tgp_1',
        phase: 'prep',
        deviceLabel: '菜刀切配',
        title: '五花肉切薄片，豆腐皮切宽条，蒜苗白与蒜苗叶分开放',
        detail: '半解冻五花肉110g切薄片；豆腐皮（干豆腐）120g切宽条；蒜苗（或京葱）150g斜刀切段，葱白与绿叶分盘。',
        durationSeconds: 180
      },
      {
        id: 'tgp_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '煸炒五花肉微焦，下蒜苗白与半勺剁椒爆香8秒',
        detail: '炒锅下1勺菜籽油，煸炒五花肉片变色微焦，下蒜苗白与半勺川娃子蒜蓉剁椒快速炒香8秒。',
        durationSeconds: 150
      },
      {
        id: 'tgp_3',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '下豆腐皮加生抽蚝油与3勺水焖90秒，撒蒜苗叶猛火出锅',
        detail: '倒入豆腐皮条，淋1.5勺生抽、半勺薄盐蚝油和3勺清水，大火焖烧90秒让豆腐皮吸饱肉汁，最后下蒜苗叶翻炒15秒断生即成！',
        durationSeconds: 150
      }
    ]
  },
  {
    id: 'dish_celery_garlicyellow_pork_rice',
    title: '香芹蒜黄猛火小炒五花肉盖饭',
    subtitle: '换新双香脆炒 · 蒜黄嫩滑如玉 + 香芹清脆爽口 · 全程大火3分钟出锅',
    category: 'rice_bowl',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 5,
    cookMinutes: 6,
    calories: 580,
    proteinGrams: 26,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'mini_rice_cooker', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_fresh_rotation_veg'],
    flavorFormula: '精准清炒咸鲜：锅边生抽1.5勺 + 食盐1/3小勺 + 白胡椒粉 + 关火拌半勺家传干果香酥辣椒酱',
    sauceDivisionNote: '全程清亮干爽快炒，绝不乱加粘稠酱汁；装碗盖饭后舀半勺家传干果辣椒酱提香酥。',
    antiFailRule: '【蒜黄防出水软烂】先炒香芹断生，蒜黄必须在最后20秒下锅大火兜炒5下立刻关火，保持金黄挺括不出汤！',
    soloPortionNote: '蒜黄是换季时最惊艳的嫩菜，跟五花肉脂香天作之合，零辣椒负担也能香到舔盘。',
    steps: [
      {
        id: 'cgp_1',
        phase: 'prep',
        deviceLabel: '菜刀切配',
        title: '五花肉切薄片，香芹切3cm段，蒜黄洗净彻底沥干切段',
        detail: '五花肉110g切薄片；香芹120g去老筋切段；蒜黄120g洗净甩干水分切4cm段。',
        durationSeconds: 180
      },
      {
        id: 'cgp_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '煸香五花肉片，下香芹大火爆炒40秒',
        detail: '锅下1勺菜籽油炒五花肉至边缘微焦，下香芹段大火快炒40秒至翠绿断生，沿锅边淋1.5勺生抽和少许盐。',
        durationSeconds: 150
      },
      {
        id: 'cgp_3',
        phase: 'plate',
        deviceLabel: '20秒猛火下蒜黄',
        title: '下蒜黄猛火翻炒20秒立刻关火出锅，盖饭拌家传干果辣酱',
        detail: '倒入沥干的蒜黄，撒少许白胡椒粉，猛火快速兜炒20秒立刻关火盖在热米饭上，吃前拌入半勺家传干果香酥辣椒酱！',
        durationSeconds: 45
      }
    ]
  },
  {
    id: 'dish_mushroom_babycabbage_pork_dual',
    title: '口蘑娃娃菜五花肉鲜汁盖浇饭',
    subtitle: '换新菌菇鲜蔬 · 口蘑先干煎爆出天然“蘑菇汤” · 清甜咸鲜不油腻',
    category: 'rice_bowl',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 5,
    cookMinutes: 9,
    calories: 560,
    proteinGrams: 27,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'mini_rice_cooker', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'duojiao_sauce'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_fresh_rotation_veg'],
    flavorFormula: '天然菌菇鲜汁：口蘑煎出鲜汤 + 生抽1勺 + 薄盐蚝油1勺 + 白胡椒粉（可选半勺剁椒提微辣）',
    sauceDivisionNote: '口蘑自带极强谷氨酸鲜味，调料务必克制，生抽蚝油各1勺即可突出食材本鲜。',
    antiFailRule: '【先菜帮后菜叶】娃娃菜菜帮和菜叶分开切；口蘑切片后先贴锅面煎香出汁，鲜味翻倍。',
    soloPortionNote: '既可盖热米饭，也可直接当鲜韭叶面的浇头，蔬菜量充足、汤汁清亮拌饭极香。',
    steps: [
      {
        id: 'mbp_1',
        phase: 'prep',
        deviceLabel: '菜刀切配',
        title: '口蘑切厚片，娃娃菜帮叶分离，五花肉切薄片',
        detail: '口蘑150g切4mm厚片；娃娃菜半颗（约200g）竖切条并将帮、叶分开；五花肉100g切薄片，切2瓣粗蒜粒。',
        durationSeconds: 180
      },
      {
        id: 'mbp_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '煸香五花肉，下口蘑厚片中大火煎软出鲜汁',
        detail: '炒锅下1勺菜籽油炒香五花肉，直接下口蘑片平铺煎90秒至边缘微黄、溢出鲜香蘑菇汁，再放粗蒜粒爆5秒。',
        durationSeconds: 180
      },
      {
        id: 'mbp_3',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '先下娃娃菜帮炒软，再放菜叶与生抽蚝油收汁盖饭',
        detail: '下娃娃菜帮翻炒45秒，放入菜叶、1勺生抽、1勺薄盐蚝油、白胡椒粉（喜微辣加半勺蒜蓉剁椒），翻炒30秒至菜叶微透明裹汁即可盖饭！',
        durationSeconds: 120
      }
    ]
  },

  // ============================================================================
  // 4. 控蛋干爽炒饭系列（3款：严格执行 1.5–2 蛋控水 & 蛋黄拌冷饭铁律）
  // ============================================================================
  {
    id: 'dish_ajisen_chahan',
    title: '味千风·自制虾粉葱油控蛋干爽炒饭',
    subtitle: '今晚主推 · 严格控蛋1.5–2枚 · 1蛋黄+油抓散冷饭 · 空锅焙碎虾粉鲜香炸裂',
    category: 'fried_rice',
    isFeaturedTonight: true,
    isFreshRotation: false,
    prepMinutes: 4,
    cookMinutes: 6,
    calories: 560,
    proteinGrams: 22,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'dried_shrimp', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_muxu_pack'],
    flavorFormula: '味千干爽鲜味：自制干焙虾粉1勺 + 锅边生抽1.2勺 + 食盐1/4小勺 + 白胡椒粉 + 关火拌家传干果辣酱',
    sauceDivisionNote: '严禁加川娃子含水剁椒（会潮湿）！出锅装盘后舀半勺家传干果香酥辣椒酱，花生芝麻配米粒绝了。',
    antiFailRule: '【控蛋干爽+5秒防糊铁律】200g冷饭绝不超过2颗蛋！只用1颗纯蛋黄+半小勺油抓散冷饭（蛋清绝不进饭）；另一颗蛋+多余蛋清先热油炸出焦泡盛出；小香葱最后10秒下锅！',
    soloPortionNote: '完美消耗前一晚迷你电饭煲多焖的那1份敞口冷藏冷饭，5分钟爆出餐厅铁板级粒粒跳舞干爽炒饭！',
    steps: [
      {
        id: 'ajc_1',
        phase: 'prep',
        deviceLabel: '焙虾粉+蛋黄抓饭',
        title: '焙碎虾皮成虾粉；200g冷饭只加1颗纯蛋黄+半小勺菜籽油抓散',
        detail: '无油空锅最小火干焙1小把虾皮30秒刀面压碎成虾粉；取出冷藏的200g干爽冷米饭，打入1颗纯蛋黄+半小勺菜籽油用手捏抓至米粒颗颗金黄松散（蛋清留碗里与第2颗全蛋打散）。',
        durationSeconds: 180,
        parallelTip: '蛋清绝对不能倒进冷米饭，这是杜绝粘锅湿糊的第一铁律！'
      },
      {
        id: 'ajc_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '热油先把蛋液炒出金黄焦泡盛出，下粗蒜爆5秒立刻倒金黄冷饭',
        detail: '锅下1勺菜籽油烧热，倒入剩余蛋液（1全蛋+1蛋清）猛火炒至边缘起金黄焦泡飘炸蛋香盛出；原锅补半勺油下绿豆粗蒜粒爆5秒，立刻倒入抓散的黄金冷米饭物理降温防糊！',
        durationSeconds: 120
      },
      {
        id: 'ajc_3',
        phase: 'plate',
        deviceLabel: '大火炒散+锅边淋生抽',
        title: '大火炒至米粒跳舞，撒虾粉、回锅焦蛋、锅边淋生抽，关火撒葱花',
        detail: '开大火压散翻炒90秒至米粒干爽弹跳，倒入自制虾粉、回锅焦香炒蛋、少许盐和白胡椒粉，沿滚烫锅边淋1.2勺生抽激出焦香，下翠绿小香葱翻10秒立刻出锅！装盘后舀半勺家传干果香酥辣椒酱。',
        durationSeconds: 120
      }
    ]
  },
  {
    id: 'dish_garlic_crisp_fried_rice',
    title: '铁板黄金脆蒜酥虾皮控蛋炒饭（没肉没菜宝藏版）',
    subtitle: '冰箱见底时的神仙救急餐 · 免剥净蒜米炼出金黄脆蒜酥 · 满屋蒜香不糊苦',
    category: 'fried_rice',
    isFeaturedTonight: false,
    isFreshRotation: false,
    prepMinutes: 4,
    cookMinutes: 7,
    calories: 540,
    proteinGrams: 19,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'dried_shrimp', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_muxu_pack'],
    flavorFormula: '铁板蒜酥味型：金黄脆蒜酥 + 自制虾粉1勺 + 锅边生抽1.2勺 + 白胡椒粉 + 装盘家传干果辣椒酱',
    sauceDivisionNote: '纯干爽铁板风味，绝不放湿酱；装盘后搭家传干果香酥辣椒酱双重酥脆。',
    antiFailRule: '【小火炼蒜酥+米饭灭火】6瓣蒜米切绿豆粗粒，冷油小火慢炸至淡微黄立刻捞出一半防余温变苦，剩一半在锅里立刻倒冷米饭瞬间降温！',
    soloPortionNote: '懒得买菜又想吃得极度讲究？只要家里还有冷米饭、免剥蒜米和2颗蛋，就能复刻铁板烧餐厅招牌蒜香炒饭。',
    steps: [
      {
        id: 'gcf_1',
        phase: 'prep',
        deviceLabel: '备料控蛋',
        title: '6瓣净蒜米去芯切绿豆粗粒，1颗纯蛋黄+半小勺油抓散冷米饭',
        detail: '蒜米去芯切均匀绿豆粗粒（大小一致才不会部分焦苦）；200g冷饭用1颗纯蛋黄+半小勺菜籽油抓散；另1颗蛋+1蛋清打散。',
        durationSeconds: 150
      },
      {
        id: 'gcf_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '冷油小火炸出淡金蒜酥盛出一半，余油大火炸香鸡蛋与米饭',
        detail: '锅下1.5勺菜籽油，冷油下粗蒜粒最小火慢炸约90秒至呈浅淡金黄立刻捞出一半沥油（余温会继续变深金酥脆）；锅里剩蒜油转大火先炒焦香蛋盛出，立刻倒黄金冷饭翻炒至干爽。',
        durationSeconds: 180
      },
      {
        id: 'gcf_3',
        phase: 'plate',
        deviceLabel: '撒蒜酥出锅',
        title: '锅边淋生抽、撒虾粉与脆蒜酥，关火下葱花出锅',
        detail: '米粒弹跳后倒回焦蛋、1勺虾粉、白胡椒粉，沿锅边淋1.2勺生抽激香，关火倒入留好的黄金脆蒜酥与小香葱兜匀装盘。',
        durationSeconds: 90
      }
    ]
  },
  {
    id: 'dish_wuhua_garlicyellow_fried_rice',
    title: '五花肉丁蒜黄干爽酱香炒饭',
    subtitle: '换新肉丁炒饭 · 猪油锅气包裹米粒 + 蒜黄清甜解腻 · 零湿酱不粘锅',
    category: 'fried_rice',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 4,
    cookMinutes: 6,
    calories: 610,
    proteinGrams: 26,
    imageKey: 'stir_fry',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_muxu_pack', 'buy_fresh_rotation_veg'],
    flavorFormula: '干爽脂香炒饭：五花肉丁70g + 控蛋1.5枚 + 锅边生抽1.2勺 + 白胡椒粉 + 蒜黄碎100g',
    sauceDivisionNote: '不放含水湿酱；装盘后按喜好舀半勺家传干果香酥辣椒酱增香。',
    antiFailRule: '【足底油+后放蒜黄】70g少量五花肉直接给足底油别干等出油，肉炒前段不淋生抽；蒜黄最后15秒下锅断生防出水。',
    soloPortionNote: '把昨晚的冷米饭和本周换新的蒜黄、五花肉合一盘，有肉有菜有蛋，吃完只洗一口锅一只盘。',
    steps: [
      {
        id: 'wgf_1',
        phase: 'prep',
        deviceLabel: '切丁+蛋黄拌饭',
        title: '五花肉70g切小丁，蒜黄切1.5cm碎段，1纯蛋黄+半勺油拌冷饭',
        detail: '半解冻五花肉切小丁；蒜黄100g彻底沥干切碎段；200g冷饭加1纯蛋黄+半小勺油抓散，另1全蛋+1蛋清先炒焦盛出。',
        durationSeconds: 180
      },
      {
        id: 'wgf_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '足底油煸焦五花肉丁，下粗蒜爆5秒立刻倒黄金冷饭灭火',
        detail: '锅下1勺菜籽油煸香五花肉丁至微焦（先不放生抽），下少许粗蒜粒爆5秒立刻倒抓散的黄金冷米饭大火翻炒90秒至粒粒干爽。',
        durationSeconds: 150
      },
      {
        id: 'wgf_3',
        phase: 'plate',
        deviceLabel: '收尾出锅',
        title: '回锅焦蛋、锅边淋生抽，最后15秒下蒜黄碎翻匀装盘',
        detail: '倒回焦蛋、沿热锅边淋1.2勺生抽、撒少许盐和白胡椒粉，最后倒入蒜黄碎猛火翻炒15秒立刻关火出锅！',
        durationSeconds: 60
      }
    ]
  },

  // ============================================================================
  // 5. 虎皮煎老豆腐 & 纯粹黄小米粥系列（2款：绝不泡塌焦壳、零酸零甜）
  // ============================================================================
  {
    id: 'dish_wuhua_onion_panfried_tofu',
    title: '猪油干香虎皮煎老豆腐（不勾芡版）+ 纯粹金黄黄小米粥',
    subtitle: '铁律升级版 · 仅用40g五花肉煸脆引猪油干煎 · 少水收干绝不泡塌焦壳',
    category: 'tofu_porridge',
    isFeaturedTonight: false,
    isFreshRotation: true,
    prepMinutes: 4,
    cookMinutes: 16,
    calories: 490,
    proteinGrams: 27,
    imageKey: 'tofu_porridge',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'family_nut_chili'],
    requiredAdditionIds: ['buy_pork_belly', 'buy_tofu_millet'],
    flavorFormula: '干香咸鲜焦壳：40g五花肉引猪油 + 生抽1勺 + 薄盐蚝油半勺 + 白胡椒粉 + 装盘舀半勺家传干果香酥辣椒酱',
    sauceDivisionNote: '绝不加半碗淀粉水久焖！收干后直接盛盘，舀半勺家传干果香酥辣椒酱配酥脆豆腐壳，绝配纯粹黄小米粥。',
    antiFailRule: '【煎豆腐不泡塌铁律】五花肉只放3–4片（40g）煸出焦脆猪油香；老豆腐煎至两面厚实金黄虎皮，只淋2勺水+生抽蚝油30秒大火收干不勾芡！',
    soloPortionNote: '先用炒锅15分钟熬出一碗飘金黄米油的零调味纯小米粥盛出，再刷锅6分钟干煎外焦里嫩的虎皮老豆腐，周五晚间最治愈！',
    steps: [
      {
        id: 'wpt_1',
        phase: 'wok',
        deviceLabel: '熬纯粹小米粥',
        title: '水沸下50g黄小米滴2滴油，中小火熬15分钟出金黄米油盛出',
        detail: '炒锅烧开600ml水，水沸后下淘洗一遍的50g黄小米（切勿冷水下锅防粘底），滴2滴菜籽油或橄榄油，转中小火半盖煮15分钟至米油浓稠，盛入大碗保温。',
        durationSeconds: 900,
        parallelTip: '熬粥期间切半盒老豆腐（190g，厨房纸吸干表面水分）、切3–4片共40g五花肉、切绿豆粗蒜粒和小香葱。'
      },
      {
        id: 'wpt_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '洗净擦干锅，先煸脆40g五花肉引猪油，把老豆腐两面煎出金黄虎皮壳',
        detail: '锅下1勺菜籽油，先将40g五花肉片小火煸至金黄焦脆拨到锅边（或盛出），平铺老豆腐厚片中小火每面煎2.5分钟至两面起厚实金黄焦壳。',
        durationSeconds: 300
      },
      {
        id: 'wpt_3',
        phase: 'plate',
        deviceLabel: '少水收干不勾芡',
        title: '下粗蒜5秒激香，淋生抽蚝油与2勺清水30秒收干，盛盘拌家传干果辣酱',
        detail: '下粗蒜粒爆5秒，沿着锅边淋入1勺生抽、半勺薄盐蚝油、白胡椒粉和仅2勺清水，大火30秒迅速翻颠收干汁水锁住焦壳，撒小香葱盛盘，挖半勺家传干果香酥辣椒酱点缀，配热乎小米粥开动！',
        durationSeconds: 60
      }
    ]
  },
  {
    id: 'dish_pan_fried_tofu_nut_chili',
    title: '葱烧蒜蓉剁椒虎皮煎老豆腐 + 纯粹黄小米粥',
    subtitle: '零肉纯煎版 · 老豆腐两面焦脆 + 川娃子蒜蓉剁椒微辣鲜香 · 1碗纯粹小米粥',
    category: 'tofu_porridge',
    isFeaturedTonight: false,
    isFreshRotation: false,
    prepMinutes: 3,
    cookMinutes: 15,
    calories: 430,
    proteinGrams: 22,
    imageKey: 'tofu_porridge',
    coreEquipmentIds: ['gas_stove', 'wok', 'knife'],
    existingCondimentIds: ['rapeseed_oil', 'basic_seasonings', 'aromatics_fresh', 'duojiao_sauce', 'family_nut_chili'],
    requiredAdditionIds: ['buy_tofu_millet'],
    flavorFormula: '剁椒焦壳味型：老豆腐190g + 川娃子蒜蓉剁椒半勺 + 生抽1勺 + 薄盐蚝油半勺 + 小香葱',
    sauceDivisionNote: '川娃子蒜蓉剁椒耐热提红油蒜香，只需半勺+2勺水快手收干，绝不把焦壳泡软。',
    antiFailRule: '【彻底擦干+不勾芡】老豆腐下锅前务必用厨房纸轻压吸干表层水分，煎起来零油爆且焦壳极脆。',
    soloPortionNote: '不想吃肉的清淡夜晚，半盒老豆腐配一碗零调味纯黄小米粥，植物蛋白充足又暖胃助眠。',
    steps: [
      {
        id: 'pft_1',
        phase: 'wok',
        deviceLabel: '熬纯粹小米粥',
        title: '水沸下50g黄小米熬15分钟盛出保温',
        detail: '600ml开水下50g黄小米滴2滴油，中小火煮15分钟出金黄米油盛出。',
        durationSeconds: 900
      },
      {
        id: 'pft_2',
        phase: 'wok',
        deviceLabel: '燃气灶+炒锅',
        title: '擦干老豆腐片，中小火两面煎至金黄虎皮焦脆',
        detail: '190g老豆腐切1cm厚片吸干水分，锅下1勺菜籽油中小火两面各煎2.5分钟至金黄焦脆。',
        durationSeconds: 300
      },
      {
        id: 'pft_3',
        phase: 'plate',
        deviceLabel: '剁椒快收汁',
        title: '下葱白与半勺川娃子蒜蓉剁椒爆香5秒，淋生抽蚝油收干出锅',
        detail: '将豆腐拨到一侧，下葱白和半勺川娃子蒜蓉剁椒爆香5秒，淋1勺生抽、半勺薄盐蚝油和2勺水大火收干30秒，撒葱花出锅配小米粥。',
        durationSeconds: 60
      }
    ]
  }
];

export const INITIAL_WEEKLY_PLAN: DayPlan[] = [
  {
    dayIndex: 1,
    dayName: '周一晚餐',
    focusLabel: '换新盖饭 · 焖2份饭留炒饭',
    dinnerId: 'dish_muxu_pork_rice',
    ricePrepFlag: 'cook_two_portions',
    prepChainNote: '迷你电饭煲焖2份米饭（最后10分钟别断电）：1份今晚配《木须肉》吃；另1份立刻挑松晾10分钟、拌半小勺菜籽油敞口冷藏，明晚秒出粒粒分明炒饭！'
  },
  {
    dayIndex: 2,
    dayName: '周二晚餐',
    focusLabel: '控蛋干爽炒饭 · 消冷饭',
    dinnerId: 'dish_ajisen_chahan',
    ricePrepFlag: 'use_chilled_rice',
    prepChainNote: '用昨晚干爽冷饭+1颗纯蛋黄拌匀（严控≤2颗蛋），空锅30秒焙碎虾皮自制味千虾粉，装盘舀半勺家传干果香酥辣椒酱，10分钟开饭！'
  },
  {
    dayIndex: 3,
    dayName: '周三晚餐',
    focusLabel: '清爽不油蒸面 · 换主食口感',
    dinnerId: 'dish_steamed_beans_pork_noodles',
    ricePrepFlag: 'noodle_or_porridge',
    prepChainNote: '隔袋温水5分钟解冻第2份五花肉；用扑粉机制鲜细圆面（仅半小勺油抓抖）水开蒸8分钟，配新鲜豆角轻焖2分钟，干爽不油腻！'
  },
  {
    dayIndex: 4,
    dayName: '周四晚餐',
    focusLabel: '无糖茄汁炝锅鲜韭叶面',
    dinnerId: 'dish_henan_tomato_noodles',
    ricePrepFlag: 'noodle_or_porridge',
    prepChainNote: '普罗旺斯番茄+半勺盒马番茄沙司（严禁加白糖！），下鲜湿韭叶面，关火淋嫩滑云朵蛋花（零煎蛋），一碗热乎酸甜适中的咸鲜茄汁面慰劳周四。'
  },
  {
    dayIndex: 5,
    dayName: '周五晚餐',
    focusLabel: '虎皮煎老豆腐 + 纯小米粥',
    dinnerId: 'dish_wuhua_onion_panfried_tofu',
    ricePrepFlag: 'noodle_or_porridge',
    prepChainNote: '仅切40g五花肉煸脆引猪油干煎半盒老豆腐（少水收干不勾芡），装盘配家传干果辣酱 + 1碗纯粹金黄黄小米粥，舒舒服服收官工作日！'
  }
];

export interface RecipeReadiness {
  recipeId: string;
  isReadyNow: boolean;
  missingItems: KitchenItem[];
  ownedCoreToolsCount: number;
  ownedCondimentsCount: number;
}

export function evaluateRecipeReadiness(
  recipe: Recipe,
  items: KitchenItem[]
): RecipeReadiness {
  const itemMap = new Map(items.map((item) => [item.id, item]));

  const missingItems: KitchenItem[] = [];
  for (const reqId of recipe.requiredAdditionIds) {
    const item = itemMap.get(reqId);
    if (item && !item.owned) {
      missingItems.push(item);
    }
  }

  for (const eqId of recipe.coreEquipmentIds) {
    const item = itemMap.get(eqId);
    if (item && !item.owned) {
      missingItems.push(item);
    }
  }

  const ownedCoreToolsCount = recipe.coreEquipmentIds.filter(
    (id) => itemMap.get(id)?.owned
  ).length;
  const ownedCondimentsCount = recipe.existingCondimentIds.filter(
    (id) => itemMap.get(id)?.owned
  ).length;

  return {
    recipeId: recipe.id,
    isReadyNow: missingItems.length === 0,
    missingItems,
    ownedCoreToolsCount,
    ownedCondimentsCount
  };
}

export interface ShoppingBudgetSummary {
  ownedCount: number;
  toBuyCount: number;
  tier1TotalCost: number;
  remainingTotalCost: number;
  readinessPercentage: number;
}

export function calculateKitchenSummary(
  items: KitchenItem[],
  recipes: Recipe[]
): ShoppingBudgetSummary {
  const ownedCount = items.filter((i) => i.owned).length;
  const toBuyItems = items.filter((i) => !i.owned);
  const toBuyCount = toBuyItems.length;

  const tier1TotalCost = toBuyItems
    .filter((i) => i.priority === 'tier1_must')
    .reduce((sum, item) => sum + item.estimatedPrice, 0);

  const remainingTotalCost = toBuyItems.reduce(
    (sum, item) => sum + item.estimatedPrice,
    0
  );

  const readyRecipesCount = recipes.filter(
    (r) => evaluateRecipeReadiness(r, items).isReadyNow
  ).length;

  const readinessPercentage =
    recipes.length === 0
      ? 100
      : Math.round((readyRecipesCount / recipes.length) * 100);

  return {
    ownedCount,
    toBuyCount,
    tier1TotalCost,
    remainingTotalCost,
    readinessPercentage
  };
}

export function toggleItemOwnership(
  items: KitchenItem[],
  itemId: string
): KitchenItem[] {
  return items.map((item) =>
    item.id === itemId ? { ...item, owned: !item.owned } : item
  );
}

export function addCustomShoppingItem(
  items: KitchenItem[],
  name: string,
  category: ItemCategory,
  estimatedPrice: number,
  spec: string
): { items: KitchenItem[]; error?: string } {
  const trimmedName = name.trim();
  if (!trimmedName) {
    return { items, error: '请输入需要添置的食材或器具名称' };
  }
  if (Number.isNaN(estimatedPrice) || estimatedPrice < 0) {
    return { items, error: '预估金额不能为负数' };
  }

  const newItem: KitchenItem = {
    id: `custom_${Date.now()}`,
    name: trimmedName,
    category,
    priority: 'tier3_pantry',
    owned: false,
    estimatedPrice: Math.round(estimatedPrice),
    spec: spec.trim() || '自定义一人食添置项',
    reason: '根据本周口味补充的定制采购项。',
    usageTip: '建议按单周能吃完的小份量采购，避免冰箱积压。'
  };

  return { items: [...items, newItem] };
}

export function markAllFreshGroceriesOwned(items: KitchenItem[]): KitchenItem[] {
  return items.map((item) =>
    item.category === 'fresh' || item.category === 'staple'
      ? { ...item, owned: true }
      : item
  );
}

export function getNeededShoppingItemsForWeek(
  weeklyPlan: DayPlan[],
  recipes: Recipe[],
  items: KitchenItem[]
): KitchenItem[] {
  const neededIds = new Set<string>();
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));

  for (const day of weeklyPlan) {
    const rec = recipeMap.get(day.dinnerId);
    if (!rec) continue;
    for (const reqId of rec.requiredAdditionIds) {
      neededIds.add(reqId);
    }
  }

  return items.filter((item) => neededIds.has(item.id) && !item.owned);
}
