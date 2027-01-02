---
id: SITE-06
title: "发布、支持矩阵与升级"
locale: zh
source_locale: en
translation_status: reviewed
status: reviewed
---

# 发布、支持矩阵与升级

Pling 的软件包使用语义化版本，已实现的 Surface 接口使用独立版本字符串。一次包发布可以只包含修复而不改变 `pling.surface/0.1`。

升级时先分清这两条版本线，再决定改动范围。

## 当前发布线

14 个源码包统一为 `0.1.0`，即首次无预发布后缀的版本。npm 发布尚待验收，最近一次已验证的发布为 `0.1.0-alpha.12`；可用本地打包教程体验候选版本。0.x API 仍可能演进，生产使用需验证应用自身环境。

| 包 | 职责 | 当前版本线 |
| --- | --- | --- |
| `@plingjs/core` | 注册表、执行、策略与结果原语 | `0.1.0` |
| `@plingjs/dom` | DOM 定位、投影、滚动与浏览器原语 | `0.1.0` |
| `@plingjs/agent` | 循环、上下文、工具与连续性契约 | `0.1.0` |
| `@plingjs/surface` | Agent Surface 投影与 `describe` / `invoke` | `0.1.0` |
| `@plingjs/surface-browser` | 页面侧 Surface 会话、WebSocket、桥接与重连 | `0.1.0` |
| `@plingjs/surface-gateway` | Surface 的 Node 传输与控制面：页面会话、配对、MCP、作用域、撤销与审计 | `0.1.0` |
| `@plingjs/delegation` | 可选委托凭证生命周期 | `0.1.0` |
| `@plingjs/continuity-http` | 可选远程连续性 HTTP 集成 | `0.1.0` |
| `@plingjs/server` | OpenAI 兼容模型网关 | `0.1.0` |
| `@plingjs/ui` | 适配器共享的界面组件与样式 | `0.1.0` |
| `@plingjs/vue` | Vue 3 适配器 | `0.1.0` |
| `@plingjs/react` | React 适配器 | `0.1.0` |
| `@plingjs/vanilla` | 无框架 DOM 适配器 | `0.1.0` |
| `@plingjs/vue2` | Vue 2.7 适配器 | `0.1.0` |

Pling 实现的 Surface 接口为 `pling.surface/0.1`，包含 `describe` 与 `invoke`，不隐含其他方法或强制传输。

## 支持矩阵

| 环境 | 支持范围 | 实际边界 |
| --- | --- | --- |
| Vue 3 | Vue 3.5.2 及以上（3.x）；当前源码 peer `^3.5.2` | 已发布 alpha.12 的元数据允许更低版本，但组件类型声明需要 3.5.2 及以上 |
| React | peer 依赖 `>=16.3` | Hooks 入口要求 React 16.8+；React 16.3–16.7 使用 `@plingjs/react/legacy`；当前源码已消除 Hooks shim 的依赖冲突，已发布的 alpha.12 仍存在此问题 |
| Vue 2 | `@plingjs/vue2` 仅支持 `^2.7.0`；2.6 及更早可使用 `@plingjs/vanilla` 手动接入 | 2.6 及更早版本缺少状态辅助函数需要的组合式 API，没有指令与自动清理 |
| 原生 JS | 无框架 peer 依赖 | 仍需要 DOM 与现代浏览器 API |
| Node | 仓库开发与网关示例要求 20+ | 这不是对无关应用服务端的限制 |

浏览器支持不是认证清单。仓库测试包含 `jsdom`、严格安装包验证和真实 Chromium + MCP 的 Todo 工作流，示例面向当前常青浏览器。依赖 Shadow DOM、iframe 访问、Web Crypto、`EventSource` 或 Web Locks 的能力会继承平台限制。上线前应在真实浏览器矩阵中测试，尤其是嵌入式 webview 与较旧的企业客户端。

## 版本与兼容策略

- 补丁版本应保持已记录的 API 与协议行为。
- 次版本可以增加能力、选项或字段。
- `0.x` 阶段若保留已知的安全或正确性缺陷，次版本仍可能包含有记录的破坏性变更。
- 破坏协议的变更必须使用新协议版本并提供迁移说明，不能藏在补丁说明里。
- 弃用 API 至少保留一个次版本，除非它正在造成主动风险。
- 安全修复面向最新已发布版本；`0.1` 没有长期支持承诺。

## 升级步骤

1. 阅读 changelog，分别比较包版本与协议版本。
2. 更新 lockfile，并把全部 `@plingjs/*` 一起升级，避免适配器与内核混用不兼容版本。
3. 运行 `pnpm check`、`pnpm typecheck` 与相关包测试。
4. 运行对应框架示例和自己的能力回归测试。
5. 演练会话过期、凭证撤销与旧记录动作。
6. 传输变化后检查网关请求体、超时与重试预算。
7. 通过功能开关上线，先比较审计结果，再扩大暴露范围。

渐进发布时，可以先让新构建在旧能力范围下观察只读能力。不要把扩大写入或危险能力与升级放在同一步。

## 已知不兼容与限制

- `@plingjs/vue2` 不支持 Vue 2.6 及更早版本；这类项目可改用 `@plingjs/vanilla` 手动接入。
- `0.1` 协议没有通用 DOM 选择器或 JavaScript 执行逃逸口。
- 跨域 iframe 运行时不作为内存对象共享，必须使用显式传输。
- 参考委托与连续性包不提供生产数据库、Redis、SSO 或完整审计归档。
- `*/testing` 入口中的内存适配器只用于测试与本地参考。
- `surface.plingjs.com` 是官方演示端点，不是多租户客户网关。
- 当前没有公开的第三方 Surface 一致性套件或认证标识。

## 发布记录

每次发布说明应列明包版本、协议版本、commit 或制品标识、测试命令、迁移影响与已知限制。基准或评测声明必须指向冻结任务集与记录模型，不能推广到所有站点或服务商。

### 0.1.0 · npm 发布待验收

- 首次无后缀源码版本，明确 Vue 3.5.2+ 最低支持、React legacy 安装修复、登录 Todo 的记录 scope 修复，并同步教程清单。
- 包版本变化，已实现的 Surface 接口仍为 `pling.surface/0.1`。
- 验收要求精确包校验、全新安装、真实 Chromium + 独立 MCP 客户端与 BFF 回读、明确的允许/拒绝/撤销和记录范围，以及无写入发布恢复演练。npm 与网站部署状态分别记录。

### 0.1.0-alpha.12 · 2026-12-27（UTC+8）

- 14 个公开包均已发布 `0.1.0-alpha.12`，当次发布后 `latest` 与 `next` 均指向本版。已实现的 Surface 接口仍为 `pling.surface/0.1`。
- [源码提交 `0655abf`](https://github.com/plingjs/pling/commit/0655abfcf28dbfd24811fef4902f4656a36656d0)、[npm 包](https://www.npmjs.com/package/@plingjs/core/v/0.1.0-alpha.12) 与[成功的正式发布工作流](https://github.com/plingjs/pling/actions/runs/51962283282)。
- 中英文 README、首页与接入说明以现有实现为主；React 教程与待办容量规则对齐，修复 Node 24 下 SSE 测试夹具兼容性。
- 迁移影响：不新增框架 API，无需增加迁移步骤。
- 验证：完整 CI、打包冒烟、14 包 registry 完整性与双标签、全新目录前后端安装及导入均通过。文档站与教程预览构建成功，不代表已经部署线上或验证真实模型调用。

### 0.1.0-alpha.11 · 2026-11-22

- 14 个公开包统一升级到 `0.1.0-alpha.11`。Surface 协议仍为 `pling.surface/0.1`。
- 源码标签为 [`v0.1.0-alpha.11`](https://github.com/plingjs/pling/tree/v0.1.0-alpha.11)；npm 发布包含 [`@plingjs/core@0.1.0-alpha.11`](https://www.npmjs.com/package/@plingjs/core/v/0.1.0-alpha.11)，其余适配器与共享包使用同一版本。`latest` 与 `next` 均指向本版。
- 新增浏览器本地记忆与自定义 Skill。记忆默认关闭；明确提出“记住”后才会自动保存。设置自动保存，清空后可在短时间内撤销。
- 四种适配器新增个人设置入口和可配置欢迎语、快捷建议、运行页签。未设置这些选项的应用保持原有行为。
- 迁移影响：新增 API 均为可选项，不需要改已有接入代码。开启记忆前，应用应为每个登录用户配置独立的 `preferencesStorageKey`。
- 验证：发布前通过 packages、cases、archive 回归、`pnpm build`、`pnpm pack:check` 与文档站构建。`pnpm typecheck` 的 examples 汇总工程存在 React/Vue JSX 类型冲突，单独包和案例检查通过。
- 已知限制：记忆与 Skill 只保存在当前浏览器；不会跨浏览器或设备同步。alpha API 仍可能变化。

完整文档索引见[文档索引](/zh/roadmap)，升级操作见[安全升级 Pling](/zh/operations/upgrade-pling-safely)。
