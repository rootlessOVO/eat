# 一味独食 · 个人一人食全栈厨房管理系统

专为独居一人食打造的动态厨房与饮食规划应用，基于 **Cloudflare Workers + Hono + D1 (SQLite) + React + Tailwind CSS** 构建，支持手机/桌面多端云端同步与 OpenAI 兼容多模型中转站 AI 厨房管家。

---

## 核心功能

- **今日实操（TodayCookView）**：自动载入今日排期晚餐（支持随时切菜），提供临期食材提醒、在库齐备度检查、分步骤勾选清单、并行备菜提示、步骤倒计时器，以及「做完打卡」弹窗（评分、复盘笔记、一键扣减食材库存、沉淀新铁律或加入吃腻冷却期）。
- **冰箱与买菜（FridgeShoppingView）**：统一管理「在库生鲜与主食」（含保鲜倒计时与份数增减）、「常备调料与酱料」（充足/偏少/用完三态切换）、「待买清单」（支持多选一键买齐入库、复制买菜备忘录）以及「厨具库」（含设备能力与使用禁令）。
- **食谱库（RecipeLibraryView）**：内置 14 道按个人红黑榜定制的一人食食谱，支持搜索、分类/换新/在库可做筛选、展示味型公式与防翻车铁律、一键排入未来 7 天晚餐、自由新增/编辑/删除食谱。
- **饮食排期（MealPlanView）**：未来 7 天滚动日历（按 `Asia/Shanghai` 日期），支持每天切换「自己做 / 外食 / 跳过」、指定菜品、米饭衔接标记（焖 2 份留次日炒饭 / 消冷饭）与周度缺料汇总。
- **记忆与设置（MemorySettingsView）**：动态维护个人饮食偏好、绝对雷区、三大酱料分工、防翻车铁律、吃腻冷却期；查看历史做饭复盘与统计；支持一键导出 JSON 全量备份或最新 `KITCHEN_MEMORY.md`。
- **多模型中转 AI 厨房管家（AiKitchenDrawer）**：
  - 兼容任意 OpenAI 协议中转站，支持在聊天窗口和应用内设置随时切换 DeepSeek / Gemini / GPT 等模型预设；
  - 支持上传或粘贴盒马订单/买菜小票截图，视觉识别食材；
  - 实时注入你的厨房记忆、设备禁令、临期食材与排期上下文；
  - **Human-in-the-loop 工具确认卡**：所有修改库存、新增/微调食谱、排期、更新记忆或厨具的操作均先生成「待确认操作卡」，经你勾选确认后才会写入 D1 数据库。

---

## 本地开发启动

### 1. 安装依赖

```bash
npm install
```

### 2. 配置本地环境变量 `.dev.vars`

复制 `.dev.vars.example` 为 `.dev.vars`（已加入 `.gitignore`，不会提交到 Git）：

```bash
cp .dev.vars.example .dev.vars
```

默认配置如下：

```env
APP_PASSWORD=eat123456
JWT_SECRET=local-dev-secret-change-me
AI_BASE_URL=https://api.openai.com/v1
AI_API_KEY=
AI_MODEL=deepseek-chat
AI_VISION_MODEL=gemini-2.5-flash
AI_MODEL_PRESETS=deepseek-chat,gemini-2.5-flash,gpt-4o-mini
```

> 提示：`AI_BASE_URL`、`AI_API_KEY` 和模型预设既可以在 `.dev.vars` 中提供默认值，也可以启动后直接在页面「记忆与设置 -> AI 中转站配置」中随时可视化修改并测试连通性（保存到 D1）。

### 3. 初始化本地 D1 数据库并启动

```bash
npm run db:migrate:local
npm run dev
```

启动后访问 `http://localhost:3000`：
- 默认访问密码：`eat123456`（由 `.dev.vars` 中的 `APP_PASSWORD` 控制）。
- 首次访问 `/api/*` 时，Worker 会自动幂等初始化个人厨房基础数据（5 件厨具、7 组常备调料、6 项待买清单、14 道定制食谱、25 条厨房记忆、未来 5 天晚餐排期）。

### 常用校验命令

```bash
npm run lint          # TypeScript 类型检查
npm test              # 运行全套 38 个单元测试（食谱规则 + 后端 CRUD + AI 中转与工具执行）
npm run build         # 构建 Worker 与前端静态资源
npm run cf-typegen    # 同步生成 Cloudflare Workers 绑定类型
```

---

## 首次部署到 Cloudflare Workers + D1

### 1. 创建生产 D1 数据库

确保已登录 Wrangler（`npx wrangler login`），创建名为 `eat-kitchen-db` 的数据库：

```bash
npx wrangler d1 create eat-kitchen-db
```

将终端输出的 `database_id`（UUID）填入 [`wrangler.jsonc`](./wrangler.jsonc) 的 `d1_databases[0].database_id` 字段。

### 2. 执行远程 D1 建表迁移

```bash
npm run db:migrate:remote
```

### 3. 配置生产 Secrets

建议通过 Wrangler CLI 或 Cloudflare Dashboard（Worker -> Settings -> Variables and Secrets）设置以下机密变量：

```bash
npx wrangler secret put APP_PASSWORD
npx wrangler secret put JWT_SECRET
npx wrangler secret put AI_BASE_URL
npx wrangler secret put AI_API_KEY
npx wrangler secret put AI_MODEL
npx wrangler secret put AI_VISION_MODEL
npx wrangler secret put AI_MODEL_PRESETS
```

> 生产环境上线后，你也可以随时在应用内的「记忆与设置」页面调整中转站地址、API Key 以及 DeepSeek / Gemini / GPT 模型预设，无需重新部署。

### 4. 部署与自动化 CI/CD

- **方式 A（推荐）：Cloudflare Workers Builds（Git 集成）**
  1. 在 Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> 绑定你的 GitHub 仓库；
  2. 构建命令填 `npm run build`，部署命令填 `npx wrangler deploy`；
  3. 之后每次 `git push` 到 `main` 分支都会自动构建并部署到 Cloudflare Workers。
- **方式 B：手动 CLI 部署**
  ```bash
  npm run deploy
  ```
- **方式 C：GitHub Actions**
  仓库已内置 [`.github/workflows/deploy-cloudflare.yml`](./.github/workflows/deploy-cloudflare.yml)，在 GitHub 仓库 Secrets 中配置 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID` 即可启用自动测试与部署。
