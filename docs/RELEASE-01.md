# RELEASE-01 · 公开发布与上线执行手册

> 状态：执行基线（2026-10-29）
> 范围：公开仓库、npm 包、文档站、示例、Surface Gateway 与带登录的 Todo 案例。
> 相关决策：[`GLOBAL-01.md`](./GLOBAL-01.md)、[`PRODUCTION-01.md`](./PRODUCTION-01.md)。

## 0. 发布目标

首发要同时满足四个条件：

1. 开发者能从 GitHub 读懂项目，从不含内部资料的干净工作区完成安装、构建和测试。
2. `@plingjs/*` 能从 npm 安装；包源码与公开仓库一致，不依赖任何私有仓库。
3. 文档、章节示例和经典案例能在 `plingjs.dev` 访问，浏览器不持有模型密钥。
4. 外部 Agent 能通过公开的 Surface Gateway 连接演示页面；高风险动作仍由页面里的真人批准。

发布以“可复现”为准，不以“本地能跑”或“文件已上传”为准。每一步都要留下可重复执行的验收命令。

## 1. 首发拓扑

首发采用“公开站 + 大陆业务域”的分层部署，不为了统一技术栈而强行合并：

```text
plingjs.dev                    Cloudflare Worker
  ├── /                        VitePress 文档（Static Assets）
  ├── /demos/*                 公开静态示例
  └── /api/agent/*             模型代理；上游密钥只在 Worker Secret

todo.hunger-valley.com         VPS + Nginx + Docker
  ├── /                        带登录的 Todo 页面
  ├── /api/*                   Todo BFF、HttpOnly 会话
  ├── /api/agent/*             同源模型代理（VPS 上的薄 Node 层）
  └── page session             BFF 在私网调用 Surface Gateway 创建

surface.hunger-valley.com      VPS + Nginx + Docker
  └── /surface, /mcp           Surface Gateway（HTTP + WebSocket）

registry.npmjs.org             @plingjs/* 正式包
github.com/plingjs/pling       公开源码、文档、示例与部署参考
```

`plingjs.dev` 由 Cloudflare 注册并托管，不直接解析到大陆服务器：`.dev` 域名没有备案，
且把公开站和业务服务拆到两个注册域会引入跨站 Cookie、CORS 与品牌割裂。业务面因此使用
已完成备案的 `hunger-valley.com` 子域；`plingjs.com` 完成备案后可按同一路径、同一来源
策略迁移，不需要改协议或代码。

`surface.hunger-valley.com` 只承载官方演示租户，不是客户应用共用的代理。企业应自托管
`services/surface-gateway`，由自己的 BFF 认证用户并签发页面会话。

Cloudflare Worker 的公开开关是 `PLING_PUBLIC_ACCESS`。准备工作完成前保持 `"false"`，
站点主动返回 `503`，不产生“半成品已上线”的状态。

## 2. 仓库拆分

内部研发仓继续保存完整演进证据；公开仓由脚本从白名单生成，不靠人工删文件。

| 内容 | 内部研发仓 | 公开仓 |
| --- | --- | --- |
| `packages/` 框架源码 | 保留 | 导出 |
| `content/` 双语教程源稿 | 保留 | 导出 |
| `website/` 文档站 | 保留 | 导出 |
| `examples/` 公开示例 | 保留 | 导出 |
| `services/`、通用 `deploy/`、`skills/` | 保留 | 导出 |
| `ops/` 生产运维代码与主机配置 | 保留 | 排除 |
| `cases/` 研发案例 | 保留 | 排除；需要公开的业务应用提升到 `examples/apps/` |
| `docs/` 设计文档 | 保留 | 排除 |
| `archive/` 历史快照 | 保留 | 排除 |
| `opensource/` 参考基线 | 保留 | 排除 |
| `website/legacy/` 旧文档 | 保留 | 排除 |

公开导出写入独立的 `.public-export/`，随后在该目录安装、测试、构建和部署。不得直接
从包含 `.env`、`cases/`、内部设计文档的工作区推送公开仓。

公开仓的 `README.md` 使用英文，`README.zh-CN.md` 提供中文入口；公开首页不列内部案例、
内部设计文档或只在本机成立的研发命令。

## 3. 版本与发布通道

14 个框架包使用同一版本。首发分两段：

1. `0.1.0-alpha.2` / `0.1.0-alpha.3` 发布到 `next`，用于真实安装与升级验证。
2. `0.1.0-alpha.4` 修正 npm 包级描述；`0.1.0-alpha.5` 补齐 React 16.3
   兼容入口、助手布局模式与教程一致性修复，并同步到两个通道。
3. 稳定版 `0.1.0` 后续发布。

执行原则：

- npm 包一旦公开，公开仓必须同时可获取对应源码；不能要求使用者访问私有仓库。
- 先完成干净工作区的 `pnpm release:check`，再登录 npm。
- `next` 验证至少包含一个全新目录的安装、类型检查、Vite 构建和导入冒烟。
- 发现错误时发布新的补丁版并移动 dist-tag；不依赖 `npm unpublish` 修正问题。
- npm 账号启用 2FA；`@plingjs` scope 的发布权限只授予必要账号。

## 4. 执行顺序

### 第 1 步：公开工作区清理

完成条件：

- `scripts/export-public.mjs` 明确排除 `website/legacy/`、内部资料和本地密钥。
- 公开 README 不引用 `cases/`、`archive/`、`docs/GUIDE.md`。
- 部署所需的 Todo 应用位于公开的 `examples/apps/`，Dockerfile、Compose 与构建脚本不再引用 `cases/077-*`。
- 所有域名、端口和服务路径统一指向首发拓扑。
- 导出后扫描不到内部路径、真实密钥和旧域名。

```bash
rm -rf .public-export
pnpm export:public
rg -n "(cases/|archive/|docs/GUIDE|opensource/|plingjs\\.com|API_KEY=.+|TOKEN=.+)" .public-export \
  -g '!pnpm-lock.yaml'
```

### 第 2 步：干净环境验收

在 `.public-export/` 内重新安装依赖，不复用内部仓的 `node_modules`：

```bash
cd .public-export
pnpm install --frozen-lockfile
pnpm check
pnpm release:check
pnpm build
pnpm typecheck
pnpm test
pnpm pack:check
pnpm --filter @plingjs/website build
```

完成条件：全部命令通过；构建产物中不出现服务端密钥；章节预览和文档链接检查通过。

### 第 3 步：Cloudflare 关闭态部署

先部署 `PLING_PUBLIC_ACCESS=false` 的版本，并配置 Worker Secrets。完成条件：

- `plingjs.dev` 与 `www.plingjs.dev` 都已绑定 Worker；`www` 正确跳转。
- 未开放时所有页面请求返回预期的 `503`。
- `/api/agent/health` 在内部验收环境返回 `configured: true`。
- Worker 日志可观测，限流规则生效。

关闭态本身已验收（2026-10-29，Version ID `88c78a34-452e-48fd-8769-016611bf74ae`）：

```text
https://plingjs.dev/                 503  关闭页
https://www.plingjs.dev/             308  -> https://plingjs.dev/
https://plingjs.dev/api/agent/health 200  configured:true
其他 /api/agent/*                    503  关闭页
```

三个模型 Secret 已写入 Worker；健康检查的 `configured:true` 只表示三项配置齐全，
真实的模型请求仍要等站点开放后，通过同源请求与上游真实响应再验收一次。

### 第 4 步：VPS 服务与外部 Agent

在目标主机部署不可变的镜像版本，环境变量来自服务器上的 `deploy/.env`，不进入镜像或仓库。
完成条件：

- `https://surface.hunger-valley.com/health`、`https://todo.hunger-valley.com/api/health`
  与 `https://todo.hunger-valley.com/api/agent/health` 正常。
- Todo 登录、用户隔离、页面会话和配对码完整走通。
- 同源模型代理能完成真实请求，浏览器只发送相对路径 `/api/agent/v1`。
- 外部 Agent 的 `describe` 可见；`delete@` 返回 `pending_approval`；页面批准后才执行。
- 撤销 Agent 后 token 立即失效；重启容器后服务恢复。
- 日志不包含 Cookie、模型密钥、Bearer token 或表单原文。

在无法访问 Docker Hub 的主机上构建时，`deploy/Dockerfile` 允许通过
`--build-arg NODE_IMAGE=<本地已有镜像>` 指定 Node 22 基础镜像；默认值仍是官方
`node:22-alpine`，不能把这个参数当成长期替代品。

Todo 首发允许访客自行注册，每个账号的数据相互隔离。账号、会话与 Todo 只保存在进程内存中，
容器重启即清空，因此公开页必须明确提示这是临时演示环境，不接收真实业务数据。生产部署要替换
`AuthStore` / `TodoStore`，并改用企业身份或受控注册。

### 第 5 步：npm `next` 发布

在公开工作区执行发布检查后，统一发布到 `next`。完成条件：

- 14 个包版本一致，全部带 `publishConfig.access = public`。
- 使用官方 registry，不以本地镜像结果代替 npm 验收。
- 在一个全新目录安装全部首发包，完成类型检查和最小示例构建。
- `next` 安装结果与文档中的导入路径一致。

### 第 6 步：切换公开地址与安装说明

完成条件：

- 文档中的安装命令、在线案例、源码路径和部署地址全部使用正式域名与正式包名。
- 不存在 `0.1.0-alpha.0`、旧域名 `plingjs.com` 或指向内部案例的链接。
- 英文与中文入口都指向相同的首发能力，不出现只有一侧可用的链接。

### 第 7 步：最终开放

顺序固定为：npm `latest` → GitHub 公开仓 → Cloudflare `PLING_PUBLIC_ACCESS=true`。

完成条件：

- GitHub 默认分支可克隆，空目录按 README 能完成安装与文档站启动。
- npm `latest` 安装与仓库版本一致。
- `plingjs.dev`、文档、五个经典案例和外部 Agent 接入页可访问。
- 关闭态开关、镜像标签和 npm dist-tag 的回滚方法已经实际演练或确认。

## 5. 验收清单

| 面 | 必须验证 |
| --- | --- |
| 源码 | 公开仓无内部目录、密钥、私有 URL；许可证与 NOTICE 完整 |
| 包 | 14 个包同版本；tarball 内只含应有源码、类型与 README |
| 文档 | 中英文路由、侧栏、正文链接、示例入口、API 索引完整 |
| 示例 | 静态案例可打开；模型请求走服务端；浏览器无 provider key |
| 登录 | HttpOnly Cookie、用户隔离、登出失效、来源校验 |
| Surface | describe、invoke、审批、撤销、限流、审计失败路径 |
| 观测 | 错误码稳定；日志不含敏感值；健康检查可区分“已启动”和“已配置” |
| 回滚 | 站点可切回 `503`；npm 可移动 dist-tag；服务可回到上一镜像 |

## 6. 回滚

- **站点内容错误**：把 `PLING_PUBLIC_ACCESS` 改回 `"false"` 并重新部署 Worker；需要恢复具体版本时使用 Cloudflare 的部署版本回滚。
- **模型代理异常**：先关闭公开访问，再轮换上游密钥或回退 Worker；不要在前端临时注入密钥。
- **npm 包异常**：发布补丁版，把 `latest` 指回上一个稳定版；对问题版本执行 `npm deprecate`，不做破坏性撤销。
- **Surface / Todo 异常**：停止 `todo` 与 `surface` 容器，撤销页面会话与 Agent token，再回退到上一镜像。
- **数据边界问题**：立即关闭外部能力面，保留审计与日志证据，不以删除日志代替处置。

## 7. 需要人工完成的凭据操作

以下操作不应由仓库脚本代替：

1. 在 GitHub 创建或确认 `plingjs/pling`，设置默认分支、仓库可见性和分支保护。
2. 在 npm 登录具备 `@plingjs` 发布权限的账号，启用 2FA。
3. 在 Cloudflare 写入 `PLING_UPSTREAM_BASE_URL`、`PLING_UPSTREAM_API_KEY`、`PLING_MODEL` 三个 Secret。
4. 在 VPS 的 `deploy/.env` 写入模型上游、Surface admin token、域名与允许来源。
5. 确认首发 Todo 的账号策略：允许访客注册、数据只存内存、重启清空，并在页面明确提示。

## 8. 当前状态

截至 2026-11-07：

- `0.1.0-alpha.7` 已发布：新增 `TaskDefinition` / `TaskRun`、任务目录、lookup 引用与面向人的执行叙述；Vue 3、React、React 16、Vue 2.7 与原生 JS 统一接入紧凑字段轨道和共享动作行；新增“引导任务 · 创建课程”案例 06。
- `0.1.0-alpha.6` 因发布时 11 个包的 `workspace:*` 依赖未被改写，从 npm 安装会报 `EUNSUPPORTEDPROTOCOL`；该版本保留为历史记录，由 `0.1.0-alpha.7` 取代。后续发布统一使用 `pnpm pack` 产物，再由 npm 发布 tarball。
- 公开仓 `main` 已重新导出并覆盖远端被内部目录污染的提交：当前树只包含 `packages/`、`content/`、`examples/`、`website/`、`services/`、`deploy/`、`skills/` 与发布脚本，不再包含 `archive/`、`cases/`、`docs/`、`opensource/`、`ops/`、`.llm` 或 `deploy/release`。提交作者为 `plingjs`。
- 14 个包已发布 `0.1.0-alpha.7` 到官方 npm registry；`latest` 与 `next` 均已在官方 registry 上验证指向该版本。alpha.6 因元数据损坏不再是任何标签的目标。
- `0.1.0-alpha.6` 的 14 个包已全部标记 deprecated（`Broken dependency metadata; install 0.1.0-alpha.7 instead.`）；`latest` 与 `next` 均指向 `0.1.0-alpha.7`。
- Cloudflare 已部署 `0.1.0-alpha.7`（Worker Version ID `2c50bb98-c550-43a9-b039-4a655d2eb5a7`）；首页、中文案例索引、API 参考、Vue 3 / React 引导任务案例与章节均返回 `200`，`www` 返回 `308`，`https://plingjs.dev/api/agent/health` 返回 `{"ok":true,"service":"pling-gateway","edge":"cloudflare","configured":true}`。
- 第 1 步已完成：公开导出已排除 `cases/`、`docs/`、`archive/`、`opensource/`、`ops/`、`website/legacy/`、本地密钥与 Vite 临时文件；干净目录中没有内部目录或真实密钥。
- 生产专用的 Cloudflare Worker、Wrangler 路由、Nginx 证书安装和镜像发布脚本已移到内部 `ops/deploy/`；公开 `deploy/` 只保留通用的 Docker、Caddy 与反向代理说明，并使用 `example.com` 占位域名。
- 第 2 步已完成：重新导出的 `.public-export/` 用 `pnpm install --frozen-lockfile` 安装通过，`pnpm check` 通过；公开示例检查覆盖 25 个示例与 4 套 recipe，文档检查覆盖 176 个目录项、172 对双语正文、65 个教程夹具。
- 公开导出器会在写出公开 `package.json` 与 `pnpm-workspace.yaml` 后重新生成 lockfile，避免把内部 workspace（含 `archive/`、`cases/` 与 `wrangler`）的依赖图带进公开仓。
- 14 个首发包已发布 `0.1.0-alpha.4` 到官方 npm registry；`latest` 与 `next` 均已指向该版本，包级描述统一为英文。
- `0.1.0-alpha.3` 增加 `@plingjs/surface-browser`，并把 Vue 页面侧 Surface 接线收敛为 `useSurfaceGateway()`；npm README 统一改为英文并链接线上文档。
- 在官方 registry 的全新目录中重新安装全部主包、Vue 3、React 19 与 Vue 2.7，导入、类型检查与 Vite 构建均通过；发布产物只包含 `dist`、类型声明与发布元数据。
- 验收中发现并修复了 Node 26 下 `localStorage` 全局不可用导致 Vue 模型设置测试依赖执行顺序的问题；现在可单独运行，也可在干净导出中全量运行。
- 验收中修复了 React `AgentDock` 在卸载瞬间仍可能执行延迟返回导航的竞态；测试改为稳定的跨时序断言。
- 公开导出器新增示例清单完整性守卫：清单列出的文件未复制成功时立即失败，不再等到公开工作区检查阶段才暴露。
- 公开导出补入根 `.gitignore` 与 `.dockerignore`，避免 `node_modules`、构建产物或本地密钥进入 GitHub 提交和 Docker build context。
- 公开仓库已推送到 `https://github.com/plingjs/pling`；`main` 当前为 `74c8d9c`（`fix(release): repack alpha.7 so npm installs resolve workspace packages`），提交作者与提交者统一为 GitHub 账号 `plingjs`。
- `plingjs.dev` 已切换为公开访问；本次 alpha.7 部署后，中英文首页、文档页、五个经典案例、四个框架的章节预览均返回 `200`，`www` 返回 `308`。
- 线上模型请求已通过 Cloudflare Worker 打到真实上游并返回 `OK`；浏览器不持有供应商密钥，模型名固定为服务端配置。
- 本地 npm 默认 registry 仍指向镜像；发布与验收均显式使用 `https://registry.npmjs.org/`，避免把镜像缓存误当成官方状态。
- 内部工作区仍包含研发改动；公开仓库只由 `.public-export` 推送，二者通过显式导出隔离。
- 第 4 步已完成：VPS 上的 `pling-api`、`pling-surface`、`pling-todo` 已用新镜像
  `plingjs:amd64`（2026-10-29）启动，分别只监听 `127.0.0.1:5192`、`5219`、`5221`。
- `https://todo.hunger-valley.com/api/health` 返回
  `{"ok":true,"service":"pling-todo-demo","surfaceConfigured":true}`；
  `https://surface.hunger-valley.com/health` 返回 `{"ok":true,...}`；
  `https://todo.hunger-valley.com/api/agent/health` 返回 `configured:true`。
- 同源模型请求已打到真实上游并返回结果；登录、创建任务、BFF 页面会话均通过。
- Todo 支持访客独立注册；验收账号与数据已在重启后清空，服务健康检查仍正常。
- 外部 Agent 已用一次性配对码完成 MCP `initialize`、`tools/list`、`describe`；
  `add_task` 执行成功，`delete@` 返回 `pending_approval`，页面人工批准后完成；
  撤销 Agent 后同一 MCP token 立即返回 `401 AGENT_SESSION_INVALID`。
- CI 会在全新 checkout 中先构建再类型检查，避免 workspace 包尚未生成 `dist` 时误报；教程预览打包会清理旧 tarball，防止取到过期版本。

第 1 至 5 步已完成：公开仓库、npm 发布、VPS 服务与 Cloudflare 公开站点均已验收。
后续工作是监控 CI 与线上错误率，并在备案完成后接入 `plingjs.com`。服务器环境变量只存在于
`deploy/.env`，不进入镜像、仓库或日志。

## 9. 变更记录

| 日期 | 变更 |
| --- | --- |
| 2026-10-29 | 建立首发拓扑、仓库拆分、npm 双通道与逐步验收基线 |
| 2026-10-29 | 完成公开导出与干净环境验收；统一首发版本到 `0.1.0-alpha.2`，修复 Node 26 下的存储测试边界 |
| 2026-10-29 | 完成 Cloudflare 关闭态部署；验收 `503` / `www` `308` / 健康检查 `200`，模型 Secret 仍待配置 |
| 2026-10-29 | 写入 Cloudflare 三项模型 Secret；健康检查变为 `configured:true`，页面继续保持关闭 |
| 2026-10-29 | 完成 VPS 部署：Todo、Surface 与同源模型代理上线；真实模型、登录、页面会话、外部 Agent 配对与人工审批全部验收通过 |
| 2026-10-30 | 将 13 个包的 `latest` 与 `next` 统一到 `0.1.0-alpha.3`；官方 registry 全新安装与框架示例验证通过 |
| 2026-10-30 | 发布 `0.1.0-alpha.4`，修正 14 个公开包的 npm 包级英文描述，并把 `latest` 与 `next` 同步到该版本；API 与运行时行为不变 |
| 2026-10-30 | 将生产专用部署配置移入内部 `ops/deploy/`；公开仓只保留通用自托管模板并移除固定生产域名 |
| 2026-11-03 | 发布 `0.1.0-alpha.5`：新增 React 16.3–16.7 legacy 入口、助手 `overlay` / `fused` 布局、深层路由修复与教程 Demo 一致性更新 |
| 2026-11-07 | 发布 `0.1.0-alpha.6`：新增任务层、lookup 引用、统一引导字段轨道与案例 06；清理公开仓内部目录 |
| 2026-11-07 | 发布 `0.1.0-alpha.7`：修复 alpha.6 的 `workspace:*` 依赖发布错误；`latest` 与 `next` 同步，公开仓 `74c8d9c` 重新导出并修复公开 lockfile，Cloudflare Worker `2c50bb98-c550-43a9-b039-4a655d2eb5a7` 完成线上验收 |
