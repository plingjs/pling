# RELEASE-01 · 公开发布与上线执行手册

> 状态：执行基线（2026-11-09）
> 范围：公开仓库、npm 包、文档站、示例、Surface Gateway 与带登录的 Todo 案例。
> 相关决策：[`GLOBAL-01.md`](./GLOBAL-01.md)、[`PRODUCTION-01.md`](./PRODUCTION-01.md)。

## 0. 发布目标

首发要同时满足四个条件：

1. 开发者能从 GitHub 读懂项目，从不含内部资料的干净工作区完成安装、构建和测试。
2. `@plingjs/*` 能从 npm 安装；包源码与公开仓库一致，不依赖任何私有仓库。
3. 文档能在 `plingjs.dev` 访问，章节示例和经典案例能在 `demo.plingjs.com` 访问，浏览器不持有模型密钥。
4. 外部 Agent 能通过公开的 Surface Gateway 连接演示页面；高风险动作仍由页面里的真人批准。

发布以“可复现”为准，不以“本地能跑”或“文件已上传”为准。每一步都要留下可重复执行的验收命令。

## 1. 生产拓扑

自 2026-11-09 起，站点按“品牌站、文档站、运行面”拆成三层。文档继续放在
Cloudflare 的 `plingjs.dev`，需要访问国内模型的示例与运行面放在阿里云 VPS
（`47.98.47.116`）+ 宿主机 Nginx + Docker：

```text
plingjs.com                    公司 / 品牌 / 商业化产品站（VPS）
www.plingjs.com                301 → plingjs.com
plingjs.dev                    开源文档、教程、API 参考、实战方案（Cloudflare）

demo.plingjs.com               经典案例与章节示例 + /api/agent/* → 127.0.0.1:5192
llm.plingjs.com                独立演示模型网关（预留；当前未启用）
surface.plingjs.com            Surface Gateway /surface、/mcp（HTTP + WebSocket）
todo.plingjs.com               带登录的 Todo 页面 + BFF + /api/agent/*
console.plingjs.com            商业化控制台（规划）
api.plingjs.com                商业化 API（保留，不复用演示模型网关）

registry.npmjs.org             @plingjs/* 正式包
github.com/plingjs/pling       公开源码、文档、示例与部署参考
```

文档站的章节示例、源码预览 iframe 与“打开在线案例”统一使用
`https://demo.plingjs.com`。文档本身仍由 Cloudflare 提供，但模型请求不再经过
Cloudflare 边缘，国内用户直接访问阿里云 VPS。

阿里云云解析需要以下记录（TTL 600 即可）：

| 主机记录 | 类型 | 记录值 | 用途 | 添加时机 |
| --- | --- | --- | --- | --- |
| `@` | A | `47.98.47.116` | 公司 / 品牌站 | 品牌站就绪后 |
| `www` | A | `47.98.47.116` | 301 → `@` | 与 `@` 同时 |
| `demo` | A | `47.98.47.116` | 示例站与章节 demo | 现在 |
| `llm` | A | `47.98.47.116` | 独立演示模型网关（可选） | 需要单独隔离模型入口时 |
| `surface` | A | `47.98.47.116` | Surface / MCP | 现在 |
| `todo` | A | `47.98.47.116` | 带登录的 Todo 示例 | 现在 |
| `console` | A | `47.98.47.116` | 商业化控制台 | 控制台上线前 |
| `api` | A | `47.98.47.116` | 商业化 API | API 上线前 |

`plingjs.dev` 的 DNS 在 Cloudflare 管理，不走阿里云云解析。如果以后要提供
`docs.plingjs.com`，建议解析到 VPS 后在 Nginx 做 301，而不是再维护一份文档。

当前运行面共用一张 Let's Encrypt 证书
`/etc/letsencrypt/live/plingjs.com/`，由 `ops/deploy/nginx/install.sh` 统一签发与续期。
当前章节 demo 直接使用 `demo.plingjs.com/api/agent`，不依赖 `llm` 子域。若要把
演示模型网关独立出去，再添加 `llm` 记录、把 `PLING_HOSTS` 补上
`llm.plingjs.com` 并重跑安装脚本，让证书覆盖新主机。
`surface.hunger-valley.com` 与 `todo.hunger-valley.com` 在迁移
窗口内继续服务，稳定后再 301 到 `.com`。

`surface.plingjs.com` 只承载官方演示租户，不是客户应用共用的代理。企业应自托管
`services/surface-gateway`，由自己的 BFF 认证用户并签发页面会话。

部署前必须满足三个前提：

1. 需要启用的主机全部解析到 `47.98.47.116`；
2. 域名备案状态允许大陆服务器对外提供 80/443 服务；
3. 服务器上的 `deploy/.env` 与 `surface.config.json` 已更新为 `.com` 主机和 Origin。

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
3. `0.1.0-alpha.10` 加入冰草商家工作流经典案例；14 个包已发布，`next` 与 `latest` 均指向该版本。
4. `0.1.0-alpha.11` 加入浏览器本地记忆、自定义 Skill 与四种适配器的个人设置；发布后同步更新 `next` 与 `latest`。
5. 无预发布后缀的 `0.1.0` 源码候选已准备；仅在同一实际发布产物的所有验收完成后发布。

执行原则：

- npm 包一旦公开，公开仓必须同时可获取对应源码；不能要求使用者访问私有仓库。
- 先完成干净工作区的 `pnpm release:check`，再登录 npm。
- `next` 验证至少包含一个全新目录的安装、类型检查、Vite 构建和导入冒烟。
- 发现错误时发布新的补丁版并移动 dist-tag；不依赖 `npm unpublish` 修正问题。
- npm 账号启用 2FA；`@plingjs` scope 的发布权限只授予必要账号。

### GitHub Actions 可信发布（npm OIDC）

`.github/workflows/npm-release.yml` 只在主分支上的 `.github/npm-release.json`
变更或手动触发时运行，默认 `publish: false`，仅打包、测试并保存 14 个包的
实际 tarball 与 SHA-512 校验清单，不写 npm。发布准备好后，在同一 PR 中更新统一包版本、
对应 changelog、网关版本与 API 参考，并将发布计划中的 `version`、`previousVersion`
与 `publish: true` 设置为已确认的新版本、当前发布版本和正式发布意图。
真实写入仅由该计划变更的 main push 触发；手动触发仅用于 `publish: false` 的演练。

由 npm 包维护者在每个 @plingjs 包的 Settings → Trusted publishing 中绑定：

- Provider：GitHub Actions
- Organization/user：`plingjs`；Repository：`pling`
- Workflow filename：`npm-release.yml`（只填文件名）
- Environment：留空（本工作流没有指定 environment）
- 允许 `npm publish` 和 `npm dist-tag`（两个权限独立；后者用于验证全组后同步 `next` 与 `latest`）。

不要在工作流落地、候选版本可以发布之前提前配置：新绑定须在两天内首次成功发布。
保留已有合法的绑定与权限设置，不需要长期 npm token，不将密码或 OTP 写入仓库。
参见 [npm 官方可信发布文档](https://docs.npmjs.com/trusted-publishers/)。

正式发布先等待同一 main 提交的完整 CI 成功，再使用通过 pack smoke 的同一批 tarball，先发布到独立
`candidate-<version>` 标签，再以公开 npm registry 进行全组完整性与新目录安装/导入检查。
验证成功后才更新 `next` 与 `latest`，逐包检查实际标签。OIDC 写权限只在发布和标签
更新两个 job 中开放，候选消费者测试没有此权限。npm 不提供跨包原子发布；
若中途失败，停止并核对已发布版本的校验值与标签，不覆盖版本、不盲目重试或回退。
同一批 tarball 校验值一致时才允许明确恢复。发布包之前记录完整 14 包的已知良好版本
SHA-512、`latest` / `next` 以及候选尚未占用的证据，写入 `release-bundle.json`；
将其与前一次可信发布的原始 receipt 交叉核验。该 receipt 同时绑定 commit 与 workflow run ID。
npm 接受发布或标签写入后，公开元数据可能延迟数分钟可见；
发布与每次标签更新后按 5 秒间隔、最长 6 分钟只读核对，超时停止并对账。
只有全部 `next` 可见之后才开始移动 `latest`。

### 中断、恢复与消费端回退

- 保留原 run ID、`verified-release-tarballs` artifact ID、ZIP SHA-256、receipt 与逐包 SHA-512。
  artifact 与 checkpoint 保存 30 天（历史 alpha.12 artifact 为 14 天）。即使 GitHub 仍允许重跑，
  原 artifact 缺失或校验不符也要停止；不要重跑 prepare、手动触发新真实发布或重新打包同版本。
  使用原 run 的 **Re-run failed jobs**，不使用 Re-run all jobs。
- 每个写入 job 在第一次可能写入前上传不可变 start marker，调用 npm 前在本地 journal 原子记录
  本次可能发出的请求，job 成功或普通失败时上传 journal。重跑先下载原 run 的 checkpoint，
  将所有可能已发出的写入与 registry 对账，再继续未触及的包或标签。
  命令失败不一定代表服务端没有写入；即使版本和标签均不可见，也不能作为未发布证明。
  若 runner 丢失、start marker 没有匹配 journal、receipt 不符或未知请求无法对账，
  不自动补发；只读检查到实际匹配的版本/标签才算确认，仍不确定时停止，查原 job 日志与 npm 支持记录。
  不删除 checkpoint 或手工编辑 journal 来绕过保护。确实未接受且无法安全恢复时，
  先留存证据并关闭旧发布计划，选择未占用的新版本重新验收。
- 部分晋升需要恢复时，使用原 artifact 内的 receipt 执行只读计划：
  `node scripts/plan-npm-restore.mjs /path/to/original/release-bundle.json`。
  它核实候选及旧版本完整性和全组标签，只输出需要恢复的项，不执行 npm 写入。
  任意未知标签或完整性错误均停止，不自动降级。由已授权维护者核对原快照与当时 registry，
  按计划先恢复 `latest`、再恢复 `next`；每项写后读回，确认 28 个标签均与快照一致。
  保留候选版本与 candidate tag，不 unpublish。已经发布的不可变版本不会随标签恢复而删除。
- 标签恢复不能回退已经安装或固定版本的用户。发布前保存实际应用的 `package.json` 和 lockfile；
  例如新解析 `^0.1.0-alpha.12` 可选到正式 `0.1.0`，即使恢复标签也不能保证它只解析旧包。
  对需要回退的消费者，恢复已验证的 manifest **和** lockfile，再用 `npm ci`（或对应 frozen 安装）
  重建依赖，并运行项目的安装、类型及业务测试；需要新建锁时明确固定已验证版本。
  在正式候选包上可用
  `node scripts/test-npm-consumer-recovery.mjs /path/to/prior-core.tgz /path/to/candidate-core.tgz`
  在隔离的本地 registry 重现这个流程；它只验证依赖为空的 core 包，不替代完整应用包图验收。
  不把旧 alpha 当作未经验证的框架兼容性修复（例如 alpha.12 的 Vue 3.5.1 类型问题）。
- 同一批 tarball 还必须通过真实浏览器验收：`node scripts/test-release-browser.mjs <bundle-dir>`
  在独立 npm 消费端严格安装完整 Todo 所需包图，核对 lockfile 的 SHA-512，不链接仓库 workspace，
  启动真实 BFF/网关/Chromium，用 MCP SDK 验证新增、切换、待确认、拒绝、撤销、缩小记录范围和允许删除，
  并独立核对完整 DOM 与 BFF 状态；禁止外部模型调用，Chrome 不可用时失败而非跳过。
  CI 的 `ci-bundle` receipt 仅用于测试、绝不可发布；真实 prepare 生成原始 receipt，
  执行浏览器验收与 `test-release-consumer-recovery.mjs`（读取旧 core 的官方 registry tarball 并校验，
  与同一实际候选 core 验证 manifest + lockfile 回退），之后才上传原始制品。
  浏览器验收还保留 browser-package-lock.json，绑定 SHA-256 并复核全部 Pling 精确依赖。
  两份验收 receipt 绑定 release-bundle SHA-256、版本及包完整性；实际发布/验证/晋升缺失或不符即停止。
- CI 与发布 prepare 使用同一个隔离 mock registry 验证写入中断、隐藏版本/标签、丢失 journal、
  分通道晋升和双标签恢复；mock 不使用真实 npm 写入权限。消费者真实精确包图另行验收。
  成功后使用同版 version / previousVersion 与 publish:false 关闭计划，避免误触发新发布。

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
rg -n "(cases/|archive/|docs/GUIDE|opensource/|plingjs\.dev|hunger-valley\.com|API_KEY=.+|TOKEN=.+)" .public-export \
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

### 第 3 步：Nginx、证书与静态站

在服务器上准备 `~/pling/deploy/release`（由 `deploy/build.sh` 生成），并确认
`deploy/.env` 中的 `PLING_*_HOST` 全部指向 `.com`。随后以 root 执行：

```bash
cd /home/plingjs/pling
sudo PLING_RELEASE_DIR=/home/plingjs/pling/deploy/release-plingjs-com-20261109 \
  ACME_EMAIL=admin@plingjs.com \
  ./deploy/nginx/install.sh
```

脚本会先启动 HTTP 验证站点，为当前启用的主机签发同一张证书，再切换到 HTTPS 配置。
完成条件：

- `demo.plingjs.com`、`llm.plingjs.com`、`surface.plingjs.com`、`todo.plingjs.com`
  的证书都包含在同一张证书中；品牌站上线后再加入 `plingjs.com` 与 `www.plingjs.com`；
- `www` 301 到 apex，HTTP 全部 301 到 HTTPS；
- 文档、独立 Demo、模型网关、Surface Gateway 与 Todo BFF 的健康检查均返回 200；
- 浏览器不出现证书警告，静态站不再由默认 Nginx 欢迎页接管。

旧的 `surface.hunger-valley.com` / `todo.hunger-valley.com` 若仍需在迁移窗口内服务，
保留原来的旧 vhost 文件；确认 `.com` 稳定后再删除。

### 第 4 步：VPS 服务与外部 Agent

在目标主机部署不可变的镜像版本，环境变量来自服务器上的 `deploy/.env`，不进入镜像或仓库。
完成条件：

- `https://surface.plingjs.com/health`、`https://todo.plingjs.com/api/health`
  与 `https://todo.plingjs.com/api/agent/health` 正常。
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
- 不存在 `0.1.0-alpha.0`、把文档指向 `plingjs.com` 的链接或指向内部案例的链接。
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

### 2026-12-27（UTC+8） · alpha.12

- 14 个包使用 npm Trusted Publishing 实际发布，官方 registry 逐包 SHA-512 与原始 CI artifact 一致，`latest`、`next` 均为 alpha.12。
- [源码提交 `0655abf`](https://github.com/plingjs/pling/commit/0655abfcf28dbfd24811fef4902f4656a36656d0)，[正式发布工作流](https://github.com/plingjs/pling/actions/runs/51962283282)全部成功；候选包使用同一制品，未重新打包覆盖。完整 CI、前端与后端独立安装和导入通过。
- npm 返回发布成功后通常数分钟才可见；本次核对原始制品与版本、标签后才恢复同一工作流。后续发布检查延长只读等待并覆盖延迟与超时回归，避免重复写入。
- 文档站全部 65 个章节预览构建与 Cloudflare 部署干跑通过，线上部署仍待授权；未验证新版本真实模型调用。npm 发布不等于站点已更新。

### 2026-11-11 · alpha.10

- 14 个包的 `0.1.0-alpha.10` 已发布到官方 npm registry；逐包核验确认 `next` 与 `latest` 标签均指向该版本。
- 发布后，npm registry 需要时间处理新版本。处理期间 `npm view` 可能仍显示 `alpha.9`；重发同一版本会返回 `409 Cannot publish over previously staged version`。应等待版本可查后再核对，不要重发或递增版本号。
- npm 全新安装、14 个包的打包冒烟、干净公开工作区的检查、构建、类型检查和测试均通过。文档站构建、65 个教程预览构建与凭据扫描通过，扫描覆盖 345 个构建产物，未发现凭据。
- 公开仓提交为 `811d15a18a28e7db3d77cb118eedab2106ec4bd0`，已推送 `v0.1.0-alpha.10` 标签；提交作者和提交者为 `plingjs`。
- Cloudflare 文档站已部署，Worker Version ID 为 `ed7c94b3-7752-4dc1-85c1-01c06ac0c17b`。经典案例“冰草商家工作台”已加入中英文案例目录，文档地址为 `https://plingjs.dev/zh/examples/bingcao-merchant-workflows-vue3`。
- 在线案例已部署到 `demo.plingjs.com`，地址为 `https://demo.plingjs.com/demos/bingcao-merchant-workflows-vue3/?lang=zh`。VPS 部署前备份位于 `/home/plingjs/backups/pling-demo-alpha10-20261111/demos`。
- `plingjs.dev` 中英文案例目录、案例文档与两个 Demo 地址均返回 `200`。公开导出排除了 `cases/`、`docs/`、`ops/`、`.llm` 和 `.env`。

### 2026-11-22 · alpha.11

- `0.1.0-alpha.11` 的 14 个包已发布到官方 npm registry；逐包核验确认 `latest` 与 `next` 均指向 alpha.11。
- 在全新临时目录从 npm 安装 13 个包并逐一导入通过；Vue 2.7 适配器导入通过；React 16.3 legacy 入口在 Vite 构建中通过。
- 公开仓提交为 `12c6489bcceb2408881a43d91ac0d781b98cdcf9`，已推送 `v0.1.0-alpha.11` 标签；提交作者和提交者为 `plingjs`。
- `pnpm check`、`pnpm release:check`、`pnpm build`、`pnpm typecheck`、`pnpm test`、`pnpm pack:check` 与文档站构建均通过。65 个章节预览已重建，凭据扫描覆盖 356 个构建产物，未发现凭据。
- Cloudflare Worker 已部署，Version ID 为 `7ad1ce64-dc66-4b58-9882-efceceddf529`。中英文教程、API 参考和案例页均返回 `200`；模型网关健康检查返回 `configured:true`。
- `demo.plingjs.com` 已更新。Vue 3、React 16、Vue 2.7 和原生 JavaScript 的记忆与自定义 Skill 案例，以及原有章节示例均已部署并抽查返回 `200`。
- VPS 部署前备份位于 `/home/plingjs/backups/pling-demo-alpha11-20261122/demos`；旧静态目录保留在 `/srv/pling/demo/demos-before-alpha11-20261122`，可用于回滚。

### 2026-11-09 · alpha.9

- 14 个包的 `0.1.0-alpha.9` 已发布到官方 npm registry，逐包核对的 SHA-512 与本地 tarball 一致。`latest` 和 `next` 已全部切换到该版本。
- 已从官方 npm 在全新目录安装并验证任务目标的启动与完成、类型检查和 Vite 构建。Vue 2.7 另用独立目录安装并验证入口；本地 tarball 冒烟同时覆盖 React 16.3 和 Vue 2.7。
- 公开仓源码为 `e4d85283a51b0af4a9ab9534e4095814319f258c`，已推送 `v0.1.0-alpha.9` 标签。标签作者为 `plingjs`。
- 文档已部署到 Cloudflare，Worker Version ID 为 `9356fde7-ba8e-4388-8576-795b8c641b2c`。全部 65 个章节预览已重建，模型展示名称与服务端的 `deepseek-flash` 一致。
- VPS 的 `pling-api`、`pling-surface` 和 `pling-todo` 已切换到 `plingjs:alpha9`。镜像使用已校验的 server 和 surface-gateway 发布包；注册、登录态、待办写入、Surface 页面会话和真实模型请求已验证。
- 本次静态产物位于 `/home/plingjs/pling/deploy/release-alpha9-20261109/`。旧容器保留为 `pling-<service>-before-alpha9-20261109`，旧静态文件保存在该发布目录的 `rollback/` 中。重启后，演示账号、数据和 Agent 会话按现有内存存储规则清空。
- 根目录的边界检查、发布检查和类型检查通过。首次并行测试中案例 069 出现一次等待超时，单独重跑通过，随后全仓串行测试通过。公开工作区的构建、类型检查、测试和打包安装冒烟均通过。
- 对 1619 个文本构建产物检查本地模型和部署凭据，未发现凭据泄漏。
- 已检查线上 93 个 HTML 入口及其资源，共 277 个 URL。两个 JavaScript 资源首次下载超时，重试后均返回 200，内容与发布产物一致。课程示例、纯指令课程示例和 Todo 入门示例的线上 HTML 与本次构建一致；旧文档域名的案例链接返回 308，并保留语言参数。

### 2026-11-07 · alpha.7 历史记录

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

第 1 至 5 步已完成：公开仓库、npm 发布、VPS 服务与公开站点均已验收。
2026-11-09 起运行面迁移到 `plingjs.com`，文档保留在 `plingjs.dev`；后续工作是监控 CI 与线上错误率，
并确认备案、DNS 与证书续期均处于正常状态。服务器环境变量只存在于 `deploy/.env`，
不进入镜像、仓库或日志。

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
| 2026-11-09 | 官方生产域名迁移到 `plingjs.com`：文档、Demo、模型网关、Surface Gateway 与 Todo BFF 统一到阿里云 VPS |
| 2026-11-09 | 文档站保留在 `plingjs.dev`；Demo、模型网关、Surface Gateway 与 Todo BFF 落在 `*.plingjs.com`，章节 demo 统一指向 `demo.plingjs.com` |
| 2026-11-11 | 发布 `0.1.0-alpha.10`：新增冰草商家工作流经典案例，14 个包的 `next` 与 `latest` 标签同步；公开仓、Cloudflare 文档站与在线案例已部署 |
| 2026-11-22 | 发布 `0.1.0-alpha.11`：加入浏览器本地记忆与自定义 Skill；14 个包的 `next` 与 `latest` 标签同步；双语教程、四种适配器案例、GitHub、Cloudflare 文档站与在线案例已部署 |
| 2026-12-27 | 发布 `0.1.0-alpha.12`：14 包 npm 可信发布、双标签与独立消费者安装验证成功；公开站点待部署 |
