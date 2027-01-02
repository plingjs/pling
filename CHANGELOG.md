# Changelog

Pling 使用[语义化版本](https://semver.org/lang/zh-CN/)。`0.x` 阶段 API 仍可能调整，
每次影响接入方式的变更都会记录在这里，并同步到 `website/releases/index.md` 的版本策略。

## [0.1.0] — 发布候选（npm 发布待验收）

- 统一 14 个公开包与 65 个教程入口到 0.1.0；Surface 接口版本仍为 `pling.surface/0.1`。
- Vue 3 最低支持版本明确为 3.5.2，React 16.3–16.7 继续使用 legacy 入口；修复旧 Hooks shim 对严格 npm 安装的依赖冲突，保留旧 React Node ESM 的实际限制。
- 修复外部 Agent 折叠记录动作与已授权记录 scope 的匹配，保证页面自身的权限、确认与业务执行一致；带登录的 Todo 启动方式与订单回执说明同步。
- 发布验收增加独立 npm 精确包安装、真实 Chromium + MCP SDK + BFF 的允许、拒绝、撤销和记录 scope 回读，以及无写入的发布中断与恢复演练。
- 0.x API 仍可能有记录的调整；部署前需按应用自身权限、浏览器、数据存储及模型配置验证。当前条目说明待发布源码，实际 npm 与站点发布证据在发布完成后补录。

## [0.1.0-alpha.12] — 2026-12-27（UTC+8）

- 整理中英文 README、首页和外部接入文档，以现有实现与安装路径为主，移除协议倡议定位。
- 对齐 React 入门示例与实际待办容量规则，补充双语回归测试；修复 Node 24 下跨环境 SSE 测试夹具兼容性。
- 新增 npm 可信发布验收流程：逐包校验、候选发布、全新目录安装和标签验证。本版不新增框架 API。

## [0.1.0-alpha.10] — 2026-11-11

- Agent 上下文可注入实时当前时刻、访问者时区与业务时区；无效时间或时区会在模型请求前失败。
- 新增跨 Vue、React、Vue 2.7 与 Vanilla 的只定位目标：助手可以滚动并高亮控件，但不会借定位执行点击或表单提交。
- 覆盖率诊断区分已声明、派生、分组、只定位与缺失控件，并明确它衡量声明覆盖，不推断自定义事件控件的可执行性。
- 增加可运行的冰草商家工作台案例08：对比原有页面与 Pling 接入，展示学员查询、课程操作、门店时区排课预览、冲突复核和控件定位。
- 重复排课在写入前复核所有日期；任一冲突时整批不写入。

## [0.1.0-alpha.11] — 2026-11-22

- 新增浏览器本地记忆与自定义 Skill，支持自动保存、清空撤销、全局使用和关键词匹配。
- 记忆默认关闭；只有用户明确提出“记住”时才自动记录。普通对话不会写入记忆，敏感信息会被拒绝。
- Vue 3、React、Vue 2.7 与原生 JS 统一提供个人设置、可配置欢迎语、快捷建议和运行页签开关。
- 限定提供给模型的个人上下文，只包含相关偏好、匹配的 Skill 和安全的页面描述，不包含页面记录或应用 store。
- 新增四种适配方式的中英文教程与可运行案例，并补齐 API 参考和自动保存、隐私边界及 Skill 匹配说明。

## [0.1.0-alpha.9] — 2026-11-09

- 助手界面收敛为素白主题，并默认使用融合模式；Vue 3、React、Vue 2.7 与原生 JS
  统一消息头、时间、双行自动增高输入框、紧凑任务轨道和页面内定位高亮。
- 任务目录新增最小 `goal()`：目标只声明结果、边界与成功条件，不携带字段、步骤、
  controller 或业务回调；Agent 通过页面真实动作完成工作，并用 `pling_complete_task`
  结束目标生命周期。
- 新增 `pling_locate` 内置定位动作。用户问“在哪里点/上传”时，Agent 必须滚动到并
  高亮真实控件，而不是只描述位置；定位是只读动作，不点击、不输入、不导航。
- 新增 `course-create-directives-vue3` 案例：只用 `v-scope`、`v-record`、`v-tool`
  完成创建课程，不定义任务、表单 surface 或自定义工具，展示最小接入路径。
- 课程工作台迁移到共享页面与最大化精简的目标接入；新增并同步中英文案例说明、
  API 索引、机器可读文档与发布检查。
- 文档站与经典案例改用 `demo.plingjs.com` 运行模型示例，文档继续由
  `plingjs.dev` 提供；发布脚本同步准备 `plingjs.com` 品牌站与运行面。

## [0.1.0-alpha.8] — 2026-11-08

- 任务层改为 agent-first：模型通过 `pling_update_task` 理解整段描述并写入工作记忆，
  页面只负责字段校验、定位、确认和真实业务写入；不再依赖页面侧自然语言正则或
  `beforeSend` 意图分类器。
- 新增 `TaskField` 的 `min` / `max` / `minLength` / `maxLength` / `pattern` /
  `validate(value, values)` 值级与业务级校验；失败时整次更新不落地，避免半截表单。
- 新增模型可调用的页面控制工具 `pling_focus_field`、`pling_review_task`、
  `pling_propose_save`、`pling_cancel_task`；它们只在 `guide.agent` 显式声明时出现，
  且不拥有第二条业务执行路径。
- 课程管理案例同步到 Vue 3、React 19、React 16.3、Vue 2.7 与原生 JS：一句话写回原表单、
  人工上传封面、只读核对、确认保存、课程库回读与重复创建均一致；修正可选价格/扣卡、
  文件重选、Vue 3 重复创建重置课程库等缺陷。
- 重写 V3-25、R-25、J-15、V2-09、C-15、REF-15 与 `docs/TASK-01.md`，同步 API 索引、
  机器可读文档和案例 README，说明任务层与固定脚本的边界。

## [0.1.0-alpha.7] — 2026-11-07

- 修复 `0.1.0-alpha.6` 的发布元数据错误：11 个包的 `workspace:*` 依赖未被改写，
  从 npm 安装会报 `EUNSUPPORTEDPROTOCOL`。本版改用 `pnpm pack` 生成发布 tarball，
  所有包依赖固定为 `0.1.0-alpha.7`。
- 功能、API 与 `0.1.0-alpha.6` 相同；`latest` 与 `next` 均指向本版。

## [0.1.0-alpha.6] — 2026-11-07

- 新增任务层：`TaskDefinition`、`TaskRun`、任务目录、引用 / lookup、人类可读动作文案，
  以及把任务从固定脚本降级为“目标 + 约束 + 工作记忆”的运行时。
- Vue、React 与原生 JS 新增引导式任务卡、任务面板和跨框架一致的引导命令处理；
  Surface 同步提供任务说明、playbook、风险与示例，外部 Agent 可复用页面声明的能力。
- 新增共享的紧凑操作行 `createGuideActions()` / `AgentGuideActions`：长推荐值不再撑宽按钮，
  改为短动作加单行省略预览，完整内容保留在聊天正文、`title` 与 `aria-label`。
- 新增 V3-25、R-25、J-15、V2-09、REF-15、C-15 等中英文教程，并补齐任务 API、lookup、
  人类可读层、API / UI 双执行与 Surface 任务的来龙去脉。
- 新增案例 06「引导任务创建课程」，同步 Vue 3、React、React 16、Vue 2.7 与原生 JS
  课程工作台；经典案例入口、API 索引、示例清单和机器可读文档同步更新。

## [0.1.0-alpha.5] — 2026-11-03

- `@plingjs/react` 新增 React 16.3–16.7 兼容入口，React 16.3 与 16.8+
  分别通过 legacy 与 hooks 入口接入；发布包冒烟同时覆盖两套入口。
- Vue 3、React 与原生 JS 的助手停靠区新增 `overlay` / `fused` 布局模式，
  教程侧栏可以用融合模式占位，而不是覆盖业务页面。
- 修复 Vue 3 与 React 深层路由直达、刷新和返回列表时的语言参数保留；
  文档补充前端路由与服务端回退要求。
- 全部教程 Demo 默认开启调试记录（`maxCalls: 8`），并统一修正中英文文案、
  审批与人工接力、异步流程、目标高亮和示例卡布局。
- 新增 React 16.3 可运行 Todo 示例，补齐各框架的路由、助手表面、反馈、
  确认与流程章节夹具，同步 API 索引与机器可读文档。

## [0.1.0-alpha.4] — 2026-10-30

- 14 个公开包统一更新 npm 包级英文描述，修正首次发布时遗留的中文元数据与
  `@plingjs/surface-browser` 占位描述。
- 本版只调整发布元数据，包 API、协议与运行时行为与 `0.1.0-alpha.3` 一致。

## [0.1.0-alpha.3] — 2026-10-30

- 新增 `@plingjs/surface-browser`：把页面侧 Surface 会话、WebSocket 传输、`describe` / `invoke`
  桥接、审批转发、配对、重连与卸载清理收敛为一个浏览器运行时包。
- Vue 3 新增 `useSurfaceGateway()` 与 `SurfaceAccessPanel`，接入方不再手写页面会话、socket、
  bridge、配对码和撤销流程；能力声明与 `expose` 白名单仍由应用显式提供。
- 新增 `@plingjs/surface-gateway`：多租户页面会话、一次性配对、Agent token、MCP 端点、
  scope 收缩、TTL、撤销、审批状态转发与审计回调的 Node 参考实现。默认绑定 loopback、
  不信任伪造的 `X-Forwarded-For`，页面过期会撤销其全部 Agent 会话；生产所需持久化、
  分布式限流与租户级管理凭证仍需接入方提供。
- 带登录的 Todo Surface 案例改用 BFF 页面会话和 `useSurfaceGateway()`；浏览器仍不接触
  Surface admin token，破坏性动作仍由页面确认。
- 13 个公开包统一升级到 `0.1.0-alpha.3`；npm README 改为英文，并链接到
  `https://plingjs.dev` 的当前文档。

## [0.1.0-alpha.2] — 2026-10-29

首个可发布 alpha 的工作版本，当前包含：

- 发布前守卫：统一版本、许可证、仓库元数据、内部依赖与 CI 包名检查。
- 许可证切换为 Apache-2.0，并随发布包携带 NOTICE。
- Tarball 冒烟：验证只发布 `dist/`、不泄漏 `src/`、不夹带 `workspace:*`，并检查 README / LICENSE。
- 修复实际发布路径：所有包通过 `publishConfig.directory = "dist"` 从产物目录发布，避免 npm tarball 误带 `src/`；`0.1.0-alpha.1` 已废弃。
- `@plingjs/core`：动作注册表、UI 原语、权限、执行流水线与变更证据。
- `@plingjs/dom`：框架无关的目标解析、可用性判定、滚动与浏览器 UI 原语。
- `@plingjs/agent`：同构会话循环、上下文组装、确认闸门、钩子、观测、评测与连续性。
- `@plingjs/vue` / `@plingjs/react` / `@plingjs/vanilla`：三种适配器共享同一套执行契约。
- `@plingjs/surface` / `@plingjs/delegation`：外部 Agent 的能力发现、调用边界与委托凭证。
- `@plingjs/continuity-http`：跨标签页 / 跨设备连续性 HTTP 集成包。
- `@plingjs/server`：OpenAI 兼容的薄 Node 网关、服务端密钥、鉴权与审计。

### Known limits

- 包仍处于 alpha，公开 API 尚未承诺稳定兼容。
- 内存后端只用于测试与本地演示；生产存储、广播和身份提供方由接入方实现。
