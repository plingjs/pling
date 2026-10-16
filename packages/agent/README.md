# @pageelf/agent

pageelf 的 **agent 层**：把「页面能力层」编排成一次真实的会话。
与 `@pageelf/core` 一样是**框架无关 + 同构**的（不含任何 UI 框架概念，将来 Node 侧复用同一个循环）。

| 模块 | 职责 |
| --- | --- |
| `loop.ts` | 会话循环：多步编排 · 原地打转检测（批内重复 / 跨轮连续重复）· 错误预算 · 空回复催答 · 配对保护 · 页面落定（settle） |
| `prompt.ts` | 页面上下文组装：动作上限 / 超限告知 / **行数据（`renderRecords`）** / 探索动作 / 不可信数据包裹 |
| `history.ts` | 三层上下文（system / summary / recent）+ 水位线压缩 + 结果截断 |
| `protocol.ts` | 模型协议：id ↔ function name 映射（`approve@order:SO-1001` → `approve_order_SO-1001`） |
| `approval.ts` / `approval-queue.ts` | 确认通道：三态 + 超时=拒绝 + `ask-always` 不给「始终允许」 |
| `hooks.ts` | PreToolUse（可拦截）/ PostToolUse（可改写）—— 业务接管 agent 行为的入口 |
| `telemetry.ts` | 观测：token / 耗时 / 成本 / 错误率 / 重试（与「审计」分工不同） |
| `retry.ts` / `chain.ts` | 分类重试 + 指数退避 + 熔断三态；`traced(withRetry(base))` 装饰器装配 |
| `session.ts` | `AgentSession`：串行 `send` / `cancel` / `events`；`LocalSession`（循环在浏览器） |
| `replay.ts` | 脚本模型：让循环逻辑可确定性测试（不联网、不花钱） |
| `evaluate.ts` | 评测：`expectIncludes` / `expectTools` / `expectNotTools` |
| `transcript.ts` | 事件流 → 展示行（各 UI 适配器共用） |
| `llm/openai.ts` | 真模型适配器：任何 OpenAI 兼容的 `/chat/completions`（DeepSeek / Moonshot / Qwen / 自建网关 / 薄 Node 层） |
| `config.ts` | 模型配置：默认值 ← 环境变量 ← 显式传的（三层合并）+ 限额校验 + 就绪提示 + 系统提示拼装 |
| `runtime.ts` | 会话接线：一份配置 → 一条能用的会话（`createAgentRuntime`） |

最省事的写法是 `createAgentRuntime()`：一份配置进去，会话 / 确认队列 / 观测 / 就绪状态都出来。

```ts
import { createAgentRuntime, resolveAgentConfig } from "@pageelf/agent";

const runtime = createAgentRuntime({
  registry: pageelf.registry,                 // 来自 @pageelf/vue 的 createPageelf()
  config: resolveAgentConfig({ env: import.meta.env }),   // 默认值 ← VITE_AGENT_* ← 显式传的
  gate: () => confirmEnabled,                 // 要不要提供人工确认通道（默认开；问不问由动作声明决定）
});

await runtime.session.send("把订单按金额从低到高排序");
```

想自己拼也可以（等价，低一层的零件）：

```ts
import { createLocalSession, createApprovalQueue, createLlmChain } from "@pageelf/agent";
import { createPolicy } from "@pageelf/core";

const approvals = createApprovalQueue({ timeoutMs: 60_000 });
const session = createLocalSession({
  registry: pageelf.registry,
  policy: createPolicy(approvals.channel),
  llm: createLlmChain({ base, model, telemetry }).llm,
});
```

### 配置三层

```
框架默认值（baseUrl/model 故意留空）  ←  .env.local 的 VITE_AGENT_*  ←  代码里显式传的

其中 `defaultApproval`（`VITE_AGENT_DEFAULT_APPROVAL=danger|kind`，默认 `danger`）决定**没写 `confirm` 的动作默认问不问**，
是声明期设定：适配器读出来落到注册表上（`registry.setDefaultApproval`），不是运行时开关。

`minActionIntervalMs`（`VITE_AGENT_MIN_ACTION_INTERVAL_MS`，默认 `0`）是**两次动作之间的最小间隔**：
跨轮本来就有模型往返的延迟，但**同一批**里的动作（一次响应里的多个调用，比如「填备注 → 保存」）
只隔一帧 —— 弹窗会「唰」地开完又关，人根本看不清发生了什么。填 300–800 比较像人在操作。
**步 = 一次动作调用**，不是一次模型调用；每次 `send()` 的第一个动作**不等**（点了立刻要有反应），
取消时立刻放行（用户都说停了，没必要等完）。只影响动作执行，不影响模型调用。
```

- `readAgentConfig(env)` / `readAgentLimits(env)`：纯函数（浏览器读 `import.meta.env`，Node 读 `process.env`）；
- `resolveAgentConfig({ env, config })`：三层合并，显式传的逐项覆盖（`limits` 也是逐项）；
- `describeAgentConfig(config)` → `{ ready, hint }`：缺什么、去哪儿补（不静默失败）；
- `composeSystemPrompt(role)`：应用的角色说明**追加**在框架规则之后（替换掉框架规则，模型会开始编 id）；
- `compactAt` / `describeLimits` / `checkAgentLimits`：压缩水位与限额校验。

## 同一轮里的连续动作

模型经常在一句话里连做几步（「先填入内容，再点提交」）。但**动作清单是轮初取的** ——
第二步的动作可能到那时才出现（输入框空了 → 提交按钮 disabled → 它不在清单里）。

所以解析名字失败时，循环会**先落定、再取一份新快照重新解析**；还是解析不出来才算未知动作。
只要 id 存在，就交给执行流水线（不可用会被如实报成 `ACTION_UNAVAILABLE`，不静默）。
安全边界：只接受 name 的「正统归属」（`toolNameOf(id) === name`），别名一律不认 ——
宁可报错，也不能把动作点到别的东西上。

## 不可用的动作要「说存在、说原因」

页面上下文里除了「当前可执行的动作」，还有一段「存在但现在不可用的动作」（`snapshot.unavailable`）。
原因有两个：模型的世界观只有动作清单，而它自己刚做成功的动作**会**从清单里消失；
不单独说明，它就会转头告诉用户「这个页面没有这个功能」。另一半原因是错误信息：
`ACTION_UNAVAILABLE` 会带上真实原因（元素被禁用 / 前置条件不满足），
**有确切原因时不再追加「多半被可见性裁剪了」的猜测** —— 那句会把模型支使去滚动、搜索。

典型案例是**层叠**：编辑弹窗打开时，底下整片页面的动作都变成「存在但现在不可用」，
原因是「元素在 inert 子树里，被 `<section.admin>`禁用」。模型于是先去做该做的事（取消弹窗），
而不是朝遮罩点一下还以为点到了（见 `cases/015-vue-order-admin-overlay`）。

## 纯聊天：同一个循环，不绑页面

不传 `registry` 就是聊天 —— 不组装页面上下文、不注入动作、也不等页面落定
（`settle` 一次都不调）。历史压缩、重试、熔断、观测、事件流全部照旧复用。
`policy` 不传时默认 `createPolicy(null)`（fail-closed）：忘了传不会变成悄悄放行。

```ts
import { createOpenAiLlm, createLlmChain, createLocalSession, Telemetry } from "@pageelf/agent";

const telemetry = new Telemetry();
const { llm } = createLlmChain({
  base: createOpenAiLlm({ baseUrl: "/llm/v1", model: "deepseek-chat" }), // 相对路径：走自己的薄 Node 层
  model: "deepseek-chat",
  telemetry,
});
const session = createLocalSession({
  llm,
  systemPrompt: "你是这个应用里的助手。",
  maxTurns: 10,                                        // 一次 send 内最多几次模型往返
  history: { maxTokens: 8192, reserveForOutput: 1024,   // 上下文预算 / 留给输出
             compactRatio: 0.8, keepRecent: 6 },        // 到 80% 水位就压缩，压缩后留 6 条原文
});
await session.send("你好");
```

事件语义（面板直接照着渲染就行）：

- `final` 是**最终回答**，一次 `run()` 恰好一条；
- `assistant` 只在「这一轮还调用了动作」时发 —— 那是动手前的说明，同一句话不会发两遍；
- `assistant_delta` 是**流式增量**（`text` 是增量不是累计）；`toTranscriptLines()` 负责把它并成一个气泡、
  最后用 `final` 的权威文本收口，所以面板不需要自己写「追加 / 替换」那套规则；
- 模型自己的回答也会进历史，所以下一轮「我刚才问了什么」能答上来。

## 取消 与 流式：都挂在 `LlmCallOptions` 上

```ts
type Llm = (messages, tools, options?: LlmCallOptions) => Promise<LlmResult>;
interface LlmCallOptions {
  signal?: AbortSignal;              // 取消：适配器透给 fetch，请求真的会停
  onDelta?: (text: string) => void;  // 流式：每段增量回调一次
}
```

第三个参数是可选的，所以**老的实现一行都不用改**就是合法的 `Llm`。两个能力都是「过程」而不是「结果」，
所以没塞进 `LlmResult`。

- 取消：`loop.abort()`（或 `session.cancel()`）会中止正在飞的调用，循环发 `cancelled` 而不是 `error`；
  取消**不重试**、也**不算熔断器的失败**（否则用户点几次停止就把模型熔断了）。
- 流式：给了 `onDelta` 且适配器支持 SSE 就走流式，最后仍然返回完整的 `LlmResult`；
  超时在流式下是**空闲超时**（每收到一段重新计时），长回答不会被总时长掐断。
  `createOpenAiLlm({ stream: false })` 可以强制走整体返回（网关不支持 SSE 时）。

例子见 `cases/012-vue-todo-complete`（`agent.config.ts` + `src/agent/chat.ts` + `<TodoChat>`）。

## 三条硬约束（来自 `opensource/lesson13-production` 的实战教训）

1. 一次响应里的多个 tool_call 必须**逐条**回填 `role="tool"`，少一条服务端就 400；
2. 历史压缩的切点**不能落在 `role="tool"` 上**（同一个配对问题换个地方发作）；
3. 确认请求**不能走**「处理用户消息的同一条串行队列」——循环等确认时已占用队列，再排队就是死锁。

还有一条是浏览器端特有的（第 4 条，见 `docs/AGENT-01.md` §4.6）：
每轮取快照前要 `await settle()` 等 Vue 把 DOM 更新落地（默认一轮宏任务 + 一帧）。
可见性本身不再依赖异步观察者回调（那是 `@pageelf/vue` 的几何判定负责的）。
测试可传 `settle: async () => {}` 关掉。

规划与取舍见仓库 `docs/AGENT-01.md`；可跑的例子见 `cases/009-vue-order-admin-agent`。

运行：`pnpm --filter @pageelf/agent test`
