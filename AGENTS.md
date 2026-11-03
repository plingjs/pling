# AGENTS.md · Pling 工作约定

本文件是仓库级约定，所有后续工作（含 AI Agent）都必须遵守。

## 1. 仓库结构：框架 / 业务 分离

```
packages/     框架（唯一真相，可被多个业务复用）
  core/         @plingjs/core  —— 框架无关内核（不含任何框架概念）
  ui/           @plingjs/ui —— 框架无关 UI 契约：message catalog / locale / theme token（不含框架、DOM）
  dom/          @plingjs/dom —— 框架无关 DOM 执行层：目标解析 / 可用性 / UI 原语 / 滚动（不含框架概念）
  surface/      @plingjs/surface —— Agent Surface 协议内核：能力投影 / describe / invoke（不含传输、鉴权、UI）
  surface-browser/ @plingjs/surface-browser —— 页面侧 Surface 运行时：会话 / WebSocket / 桥接 / 重连（不含 UI）
  delegation/   @plingjs/delegation —— 可选委托凭证集成包：契约 / 内存适配器 / 浏览器客户端 / Web HTTP+SSE（不含数据库、Redis、SSO）
  agent/        @plingjs/agent —— agent 层：循环 / 上下文 / 协议 / 确认 / 钩子 / 观测 / 评测（同构）
  continuity-http/ @plingjs/continuity-http —— 可选跨设备连续性集成包：浏览器 HTTP authority / Web Request→Response handler / 测试内存后端（不含数据库、SSO、UI）
  server/       @plingjs/server —— 薄 Node 层：模型代理 / 密钥 / 鉴权 / 审计 / 限额（不含 UI 框架概念）
  vue/          @plingjs/vue   —— Vue 适配器 + 指令 + 问答入口 / 调试面板
  vue2/         @plingjs/vue2  —— Vue 2.7 适配器：指令 / 只读状态 / 共享问答入口（不含 Vue 3 依赖）
  react/        @plingjs/react —— React 适配器：Provider / ref 声明 / 记录 / 区域 / 状态 / 问答入口（不含 Vue 依赖）
  vanilla/      @plingjs/vanilla —— 原生 JS 适配器：显式声明 / 记录 / 区域 / 状态 / 浮动问答入口（不含 Vue / React）
examples/     对外精选示例：可运行教学面，文档站直接读同一份源码并 iframe 运行
cases/        内部研发证据：逐次验证的业务案例，只放业务组件 / 数据 / demo / 测试，零框架代码
content/      对外教程正文与目录契约：英文源稿、中文译稿、公开导出
website/      文档站（VitePress）：指南 / 参考 / 实战 / 深入 —— **对外文档的唯一真相**
services/     可独立运行的参考服务：Surface Gateway（传输、配对、MCP；不含页面业务）
deploy/       官方站点拓扑：构建产物、反向代理、TLS、Compose 与环境边界
skills/       Agent 使用指南：可复用的接入与排障流程，不包含框架实现
archive/      历史快照（001–007）：框架收敛前的逐版证据，只读
docs/         设计文档与案例索引
opensource/   只读参考基线
```

**硬性要求**

- 框架代码只允许出现在 `packages/`。`cases/` 与 `examples/` 里**不允许**再出现 `src/core`、`src/tool`、`src/adapters`。
- `cases/` 是内部研发证据，`examples/` 是对外教学面。不要为了做公开示例去批量改造旧案例；
  公开示例必须独立、精简，并直接复用 `packages/` 的当前 API。
- 每个公开示例必须同时提供 `examples/demos/<id>/demo.json`、真实源码和 `website/examples/<id>.md`。
  文档站代码面板只读这些真实源码，禁止另存一份“展示代码”。`pnpm check` 会校验文件、焦点锚点、入口与声明是否漂移。
- 框架**不允许** import 业务模块。业务需要的能力，通过 props / 事件 / 插槽暴露（例：`AgentPanel` 的 `@executed` 与 `#compose`）。
- `@plingjs/core` 里不允许出现 Vue / React 概念；框架相关的东西放各自的适配器包。
- `@plingjs/ui` 里不允许出现 Vue / React / DOM 适配器概念；它只提供语言目录、翻译与主题 token，
  由各适配器消费，避免三端文案和 token 各自漂移。
- `@plingjs/dom` 里不允许出现 Vue / React 概念；它只处理 DOM 与浏览器行为，供各适配器共用。
- `@plingjs/agent` 里不允许出现任何 UI 框架概念（它是同构的，将来 Node 侧要复用同一个循环）。
- `@plingjs/server` 里不允许出现任何 UI 框架概念，也不允许 import `@plingjs/vue`；它只认识模型请求。
- `@plingjs/react` 里不允许 import `@plingjs/vue`；两个适配器共享 core / dom / agent，不互相复制执行逻辑。
- `@plingjs/vue2` 里不允许 import `@plingjs/vue` 或 `vue` 3；它只连接 Vue 2.7 的指令与生命周期到现有 DOM 运行时。
- `@plingjs/vanilla` 里不允许 import Vue / React；它只把 DOM 元素与声明接到 core / dom 上，不复制执行逻辑。
- `@plingjs/surface` 里不允许出现 UI 框架、传输层或第二套权限逻辑：它只做能力投影与协议边界，
  执行一律注入现有 executor；通用 `click(selector)` / `eval` 这类逃逸口永远不允许加入。
- `@plingjs/surface-browser` 里不允许出现 Vue / React / 业务 UI；它只把页面会话、WebSocket、
  Surface 桥接与审批转发接到 `@plingjs/surface` 和现有 executor 上，不复制协议或权限逻辑。
- `@plingjs/delegation` 里不允许出现 UI 框架、数据库客户端、Redis/消息队列 SDK 或企业 SSO：
  它只定义委托凭证 / 事件 / 身份三个 port、内存适配器、浏览器客户端与 Web 标准 HTTP/SSE handler。
  具体存储、广播和登录必须由案例或企业后端实现。
- `@plingjs/continuity-http` 里不允许出现 UI 框架、数据库客户端、Redis/消息队列 SDK 或企业 SSO：
  主入口只定义 `ContinuityBackend` / 身份 port、浏览器 HTTP authority 与 Web 标准 handler；
  内存实现只能从 `@plingjs/continuity-http/testing` 导出，且必须标明仅用于测试与本地参考。
- **状态暴露（`useAgentState` / `usePlingState` / `pling.state`）只读**：写回一律走声明成动作（这样才有权限与确认闸门）。
  并且只暴露「对 agent 有意义的视图」，**不许把整个 store（Pinia / Vuex）倒进上下文**——理由见 `docs/STATE-01.md`。

## 2. 依赖：只保留一份 node_modules

pnpm workspace（`packages/*`、`services/*`、`examples`、`cases/*`、`archive/*`、`website` 为成员），依赖落在共享 store，零冗余。
新案例不要自行 `npm install`；`packages/*` 之间用 `workspace:*` 互相引用。

## 3. 快照式迭代（copy-forward）

方案仍在演进，**每一次成果都放进独立文件夹**，互不覆盖。

- 新业务案例：`cases/NNN-<简述>`；基于前面的做 → 先 `cp -r`（或 `rsync -a`）复制成新编号再改，**不直接改旧的**。
- 对外精选示例不按案例编号演进：稳定场景放 `examples/demos/<id>/`，直接维护；实验仍在 `cases/` 里做。
- 框架本身在 `packages/` 里**就地演进**（它已经是唯一真相，不再逐版复制）。
- 要冻结某一版的框架行为作为证据 → 整份快照进 `archive/`，此后只读。
- **历史成果永不删除**：收敛只做「移动位置」，不许删文件夹。`archive/001` ~ `archive/007` 是逐版证据，必须一直在；`archive/` 是只读区，不是垃圾区。要舍弃某版，先问用户。
- **每次新增 / 移动案例，必须同步更新 `docs/INDEX.md`。**

## 4. 文档

- **主教程 `docs/GUIDE.md`（《Pling 框架教程 · 以 Todo 为例》）必须与框架同步更新**：
  框架新增能力、改 API 名、改默认值时，在同一个改动里补 / 改它（用法进 §3–§10，理由进 §11），
  并在它 §13.1 的能力对照表记一行。用户的知识同步以这份文档为主，**它过期等于框架失真**。
- **章节目录的唯一真相是 `content/TUTORIAL-OUTLINE.md`**：章节 ID、英文规范标题、顺序与状态只在那里定义。
  新增 / 删除 / 重命名 / 移动章节时先改它，再改 `content/tutorial/` 或 `website/`；禁止只在正文里悄悄新增章节。
- **文档站 `website/`（VitePress）是对外文档的唯一真相**：正文先写进 `content/tutorial/`，再由 `website/`
  负责导航、页面契约与构建；不要另起第二份教程。`docs/GUIDE.md` 是迁移期的过渡文本，内容搬完即退役。
- 文档站**不复制** `docs/` 设计文档的正文（那是内部讨论，会变）：要么链接，要么等正文定稿再搬。
- **第三方 Agent / Agent Surface 的方向以 `docs/SURFACE-01.md` 为准**：协议新增方法、改变安全边界或暴露范围时，
  同一次改动必须更新该文档与 `@plingjs/surface` 的一致性测试；稳定后才进入 `website/`。
- 每个案例自带教程：`cases/<folder>/docs/TUTORIAL.md`，结构参考 Vue 文档：介绍 / 快速上手 / 详细功能 / API 参考 / 已知限制。
- 内部设计 / 讨论文档用中文；对外开源文档（README 等）用英文或中英双语。

## 5. 命名

产品名统一为 **Pling**（中文名「页灵」；全称 Page Intelligence，符号 π）。
代码里一律用 `Pling` / `pling` 前缀：

- 包名 `@plingjs/*`（`core` / `ui` / `surface` / `agent` / `server` / `vue` / `case-0XX-…`）；
- 公开 API `createPling` / `usePling` / `PlingOptions` / `PlingElement` / `PlingVue`、常量 `PLING_KEY` / `PLING_REAL_MODEL`；
- 框架自动生成的动作 id `pling_reveal_*` / `pling_scroll_*` / `pling_resume_flow`；
- DOM 标记 `data-pling-*`、存储 key `pling:*`、网关头 `x-pling-request-id`。

**不要写成 `pi` / `PI` / `Pi`（句中）、`createPi` / `createPing` / `piAgent`。** 详见 `docs/BRAND.md`。
`archive/` 保持冻结的 `@pageelf/*` 命名（它不依赖框架包），不进改名范围。

## 6. 验证

**Demo 轮数**：所有案例 demo 的 agent 会话统一把 `maxTurns` 设为 100，在入口显式配置
`createPling({ agent: { config: { limits: { maxTurns: 100 } } } })`。框架与生产默认仍保持 10 轮，
不为 demo 改全局默认。

改完跑根目录的 `pnpm check`（边界守卫，见 `scripts/check-boundaries.mjs`）、`pnpm release:check`（发布契约）、`pnpm typecheck` 与 `pnpm test`（后两者递归覆盖 `packages/` + `cases/` + `archive/`）；单个包 / 案例用 `pnpm --filter <name> test`，起案例用 `pnpm --filter <name> dev`。

**教程验证**：带可运行夹具的章节，除上述检查外还必须跑 `pnpm tutorial:check <id>`。
人工测试用 `pnpm tutorial:dev <id>`；两者都从本地 tarball 安装，不允许只验证 workspace 源码路径。
章节夹具放在 `examples/tutorials/`，并在 `examples/tutorials/registry.json` 登记。

**发布产物**：`pnpm build` 生成各包 `dist/`；`pnpm pack:check` 会把全部可发布包真的打成 tarball，
在一个临时项目里安装、类型检查、Vite 构建并跑一次导入冒烟。改 `packages/*/package.json` 的
`exports` / 依赖 / 构建配置后必须跑它。工作区开发仍从 `src` 取源码，不需要先 build。
