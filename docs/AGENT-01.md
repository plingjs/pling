# AGENT-01 · agent 层规划与 M1 落地

> 日期：2026-10-14
> 范围：`@plingjs/agent` 骨架 + `cases/009` 闭环（M1）
> 参考基线：`opensource/lesson13-production`（Node Agent 运行时，同一范式的成熟实现）

## 0. 一句话

页面能力层（`v-tool` / `v-scope` / 原语 / 保真度 / 权限）已经跑通，缺的是**编排**：
谁来组上下文、谁来管历史、谁来调模型、谁来拦确认、谁来记观测、谁来跑评测。
这一层就是 `@plingjs/agent`。

## 1. 分层与职责（定稿）

```
@plingjs/core    契约与执行：注册表 · 原语 · 权限 · 单动作流水线（createExecutor）
@plingjs/agent   编排：会话循环 · 上下文组装 · 模型协议 · 确认闸门 · 钩子 · 观测 · 评测
@plingjs/vue     界面：指令 · 调试面板 · 问答入口 <AgentChat> · 转录映射
apps/proxy       薄 Node 层（M4）：鉴权 → 企业后端 → 模型 + 审计 + 密钥
```

三条理由：core 要稳（被多框架复用的契约）；agent 层会快变（prompt / 裁剪 / 重试会反复调）；
node 侧以后要复用**同一个**循环，循环留在 core 会让浏览器内核背服务端的包袱。

`core` 侧唯一改动：把执行流水线抽成 `createExecutor`（`runtime.ts` 的简单循环改为委托它），
这样「怎么执行」只有一份实现。

## 2. 同构缝：循环要能在两侧跑（本期只切缝，不实现远端）

```
AgentSession（对外契约：send / cancel / reset / status / events）
  ├─ LocalSession  ← 本期：循环在浏览器，模型调用走注入的 Llm
  └─ RemoteSession ← M4：循环在薄 Node 层，浏览器只做「上报快照 + 执行 + 回传」
```

面板与业务只依赖 `AgentSession`：切换拓扑 = 换一个构造调用，业务代码零改动。
`<AgentChat>` 是纯展示组件（事件流入、send/reply 出），因此天然适配两种拓扑。

## 3. 从 lesson13 移植了什么（TS 重写 + 浏览器语义）

| lesson13 | Pling | 备注 |
| --- | --- | --- |
| `agent.js` 循环 | `loop.ts` | 多步编排、原地打转检测、错误预算、空回复催答 |
| `permissions.js` + `approval_flow.js` | `approval.ts` + `approval-queue.ts` | 三态确认、超时=拒绝、`ask-always` 不给「始终允许」 |
| `context_manager_v2.js` | `history.ts` | 三层上下文（system/summary/recent）+ 水位线压缩 + 结果截断 |
| `token_counter.js` | `tokens.ts` | CJK 感知估算 |
| `validation.js` | （沿用 core 的 `validateArgs`） | 本期只做必填校验，宽容转换留 M2 |
| `errors.js` | （沿用 core 的 `ActionError`）+ 可行动错误 | `ACTION_NOT_FOUND` 附可用动作清单 |
| `hooks/hook_registry.js` | `hooks.ts` | PreToolUse 可拦截 / PostToolUse 可改写 |
| `telemetry.js` | `telemetry.ts` | llmCall / toolCall / retry / 成本估算 |
| `llm_retry.js` + `llm_chain.js` | `retry.ts` + `chain.ts` | 分类重试 + 退避 + 熔断三态；`traced(withRetry(base))` |
| `evaluate.js` | `evaluate.ts` | `expectIncludes` / `expectTools` / `expectNotTools` |
| —— | `protocol.ts` | **原创**：id ↔ function name 映射（`approve@order:SO-1001` 不是合法 function name） |
| —— | `prompt.ts` | **原创**：快照组装（上限 / 超限告知 / 探索动作 / 不可信数据包裹） |
| —— | `replay.ts` | **原创**：脚本模型，让循环逻辑可确定性测试（lesson13 只有假 LLM 桩） |
| —— | `transcript.ts` | **原创**：事件流 → 展示行，各 UI 适配器共用 |

不做：`memory_*`（跨会话记忆）/ `skills` / `mcp` / `cron` / `subagent` / `gateway` —— 与浏览器无关。

## 4. 三条硬约束（lesson13 踩过的坑，已固化为回归用例）

1. **一次响应里的多个 tool_call 必须逐条回填 `role="tool"`** —— 少一条配对就断，服务端 400。
   本期实现：每个调用无论成功 / 失败 / 被拒 / 被跳过 / 抛异常，都恰好回填一条。
2. **历史压缩的切点不能落在 `role="tool"` 上** —— 同一个配对问题换个地方发作。
   本期实现：`History.compact()` 会向前回退切点，保证 tool 消息不失去它的 assistant。
3. **确认请求不能走「处理用户消息的同一条串行队列」** —— 循环等确认时已占用队列，确认回复再排队就是死锁。
   本期实现：`ApprovalQueue.reply()` 是独立入口，不经 `session.send()`。

## 4.5 「始终允许」的粒度：按**动作形状**，不按 id

浏览器实测暴露的问题：Pling 的 id 是**元素级**的，42 行列表 = 84 个 id。
如果会话内授权按 id 记，用户点一次「始终允许」只授权了一行 —— 等于没用。

于是引入 `actionShapeOf(id)`（`packages/core/src/ids.ts`）：

```
approve@order:SO-1001  →  approve@order:
toggle_sort           →  toggle_sort
```

- 「始终允许」按形状记（`policy.alwaysAllow` 存形状）；
- 形状带「动词 + 作用域」前缀，所以不会把「审批」和「删除」混为一类；
- `danger` 本来就不提供「始终允许」，最危险的一类永远只批本次；
- 错误提示里的动作清单也用同一个函数折叠同类 id（规则只有一处实现）。

代价与边界：同一页面上若有两个语义不同、却共享同一形状的动作，会被一并授权。
后续可以做「按 kind 全量授权」的配置项（对应 Qwen Code 的 `ApprovalMode.AUTO_EDIT`），
现在先按形状——它最接近用户点下按钮时的心理模型。

## 4.6 页面落定：执行后先 settle，再取快照（浏览器实测发现）

`loop.ts` 每轮取快照前会 `await settle()`。这不是保险丝，是**必要**的一步。

现象（headless Chrome 实测）：让 agent 先搜索 `SO-1001`、再删除 `SO-1001`，
第二步被判成 `ACTION_NOT_FOUND`。逐步量出来的事实是：

| 时刻 | DOM 行数 | 快照里有 `remove@order:SO-1001` 吗 |
| --- | --- | --- |
| 搜索刚执行完 | 1 | 否 |
| 等 1 帧 | 1 | 否 |
| 等 2 帧 | 1 | 不稳定（复跑 3 次里有 1 次仍是「否」） |
| 再等一个宏任务 | 1 | 是 |

两个叠在一起的原因：

1. **DOM 还没重渲染**（Vue 的更新在微任务里 flush）→ 新行根本不在 DOM 里；
2. **可见性是从异步观察者回调里读的缓存**（`IntersectionObserver`）→ 行虽然被复用了、位置变了，
   缓存里却还是「不可见」。等帧数只是碰运气，量出来的 3 次里就有 1 次失败。

两条各自治本：

- `settle`：每轮取快照前让出「一轮宏任务 + 一帧」，保证 DOM 更新与布局已经落地。
  `LoopOptions.settle` 可注入，测试传 `async () => {}` 关掉。
- **可见性改判几何**：`@plingjs/vue` 的 `scope.ts` 现在用同步的 `getBoundingClientRect()`
  算「元素此刻是否在容器可视区」，观察器只负责「变了就广播」。正确性不再建立在异步回调上。

> 推论（006–022 时的行为）：行内动作只暴露给此刻可见的行，所以「审批 / 删除某一行的某个订单」
> 必须先搜索 / 筛选把它带进可见区。S12（034）起改进了这一条：活跃区域内、但滚在视口外的行
> 仍会以 `recordIds` + `offscreenRecordActions` 保留身份，执行前由适配器 `reveal` 自动滚动。
> 不可见的全局动作仍然要靠探索动作带回可见区；「知道 id 就直接填，不知道才搜索」成为新的默认。

## 5. M1 的验收（已达成）

- `packages/agent`：11 个模块，72 个测试，覆盖协议映射 / 多步编排 / 配对保护 / 死循环 / 错误预算 /
  取消 / 钩子拦截与改写 / 确认三态与超时 / 重试分类与熔断 / 历史压缩 / 上下文组装 / 评测。
- `cases/009-vue-order-admin-agent`：业务代码与 008 **逐字节相同**，19 个测试
  （8 个业务回归 + 11 个端到端）。
- 浏览器实测（headless Chrome CDP）：排序任务过确认后首行真的从 `SO-1042` 变成 `SO-1001`；
  搜索两步（输入 + 回车）后列表真的只剩 `SO-1005`；同一类动作第二次不再弹确认；
  模型调用不存在的动作时事件流里有 `tool_result / ACTION_NOT_FOUND`（不再静默）；
  控制台只有 007 那条
  `export_report` 候选不唯一的预期告警，无异常。
- 端到端断言的是**业务 DOM 真的变了**（不是「函数被调用过」）：
  排序改变首行、搜索只剩一行、筛选后状态全为待审批、删除必须过确认闸门。
- 未声明元素：模型只能拿到 `ACTION_NOT_FOUND` + 可用动作清单，业务毫发无损。

## 6. 剩余 / 已知问题（按优先级）

1. **确认闸门没有倒计时 UI**：队列支持超时（默认拒绝），但 `<AgentChat>` 只显示按钮，没有剩余时间提示。
2. **动作清单没有按信息量排序**：同类行内动作已折叠（018），视口外行也能按记录 id 引用（034）；
   还没做的是让全局动作优先于长列表行内动作进入前 N 条。截断仍按注册顺序。
3. **没有模型回退**：`createLlmChain` 提供重试、指数退避、熔断与观测，但没有「主模型熔断后切备用模型」的策略。
4. **远端会话未实现**：`AgentSession` 接口已定义，但仓库目前只提供 `createLocalSession`；没有可用的 `RemoteSession` 或 `createRemoteSession` 实现。

以下能力已落地，不再列在缺口里：OpenAI 兼容模型调用与流式 SSE（M2）、`expect` 后置条件与
`EXPECTATION_FAILED`（S4）、参数类型宽容转换（`packages/core/src/params.ts`）、
动作 id ↔ function name 映射与撞名去重、Pinia / Vuex 白名单状态视图。

## 7. 里程碑

- **M1（已完成）**：`@plingjs/agent` 骨架 + 脚本模型闭环 + `cases/009`
- **M2（已完成）**：OpenAI 兼容模型直连 + 流式 + 重试 / 熔断 / 观测；真模型用例与脚本模型共用评测契约
- **M3（大部分完成）**：跨路由导航、调试面板与 token / 成本观测已落地；确认队列有超时，但聊天界面仍未显示倒计时
- **M4（部分完成）**：薄 Node 网关与跨设备连续性服务端参考已落地；把 agent 循环整体搬到 Node 层的远端会话仍未实现
