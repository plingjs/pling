# 外部 Agent 能力面

> 目标读者：希望让「用户自己的 Agent」安全接入企业页面的前端与架构同学。
> 这一版把页面能力投影成一份机器可读契约：外部 Agent 不读 DOM、不猜选择器，
> 只用 `describe / invoke` 发现并调用企业允许的业务动作。

---

## 介绍

### 浏览器自动化缺的不是“点击能力”

CDP、Playwright、视觉 Agent 都能点到页面。但在真实业务里，企业更关心：

- 这个页面**允许**外部 Agent 做什么？
- 当前这一行是哪个业务记录？
- 这个动作会不会删数据？要不要确认？
- 执行完以后，业务结果真的变了吗？

案例 041 用两个标签页回答这些问题：

```text
业务页面（Vue + 现有 v-tool / v-record）
  registry
     │
     ▼
@plingjs/surface  describe / invoke
     │
     ▼
页内传输桥（案例用 BroadcastChannel）
     │
     ▼
外部 Agent 标签页（没有 Vue、没有 store、没有业务 DOM）
```

页面里的 Agent 和外部 Agent 共用同一份能力注册表。**动作只声明一次，权限与执行也只有一条路。**

### 本案例刻意做出的边界

| 做 | 不做 |
| --- | --- |
| 显式 allowlist：只开放搜索、筛选、排序、审批 | 不开放删除、编辑、打电话 |
| 同类行内动作折叠成 `approve@order(record)` | 不把 42 行 × 多个按钮铺成上百条能力 |
| 审批在业务页面由真人确认 | 不让外部 Agent 自己“同意” |
| `invoke` 复用现有 executor | 不复制权限、确认、期望、变更证据 |
| 传输层留在 demo | 不把 BroadcastChannel / MCP / postMessage 放进协议内核 |

它证明的是**能力契约与执行闭环**，还不是完整的企业安全方案。身份、委托凭证、后端授权、
限流与审计仍必须在上线前补上。

---

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-041-vue-order-surface dev
```

打开两个标签页：

1. 业务页面：`http://localhost:5194/demo/`
2. 外部 Agent：`http://localhost:5194/demo/agent.html`

也可以直接点业务页面顶部的「打开外部 Agent ↗」。

### 四个可手动验证的任务

1. **找出金额最高的待审批订单**
   外部页从 `describe().context.records` 计算，不读页面 DOM。
2. **审批金额最高的待审批订单**
   业务页面会弹出「外部 Agent 请求确认」。点「拒绝」→ 返回 `PERMISSION_DENIED`；
   点「允许本次」→ 订单状态真的变成「已通过」。
3. **搜索 Globex**
   外部页调用 `search_query` + `search_enter`，当前筛选结果数随之变化。
4. **清空筛选，回到全量列表**
   调用 `search_query("")`、`search_enter`、`set_status("all")`。

外部页右侧会列出 `describe()` 返回的能力。你会看到：没有 `remove@order`、
没有 `edit@order`、没有 `call_customer@order`。

---

## 详细功能

### 1. 能力只声明一次

案例复用了订单业务已有的声明：

```vue
<button
  v-tool="{ id: `edit@order:${order.id}`, desc: `编辑订单 ${order.id}` }"
>编辑</button>

<button
  v-tool="{
    id: `approve@order:${order.id}`,
    kind: 'write',
    confirm: true,
    desc: `审批通过订单 ${order.id}`,
  }"
>审批</button>
```

页面内 Agent 和外部 Agent 都从同一个 registry 读取它们。外部接入不需要再写一套“给第三方用”的工具。

审批动作只多了一个声明：`confirm: true`。它表示**这个动作执行前必须经人确认**，
与全局“默认问不问”的配置无关。其他写动作也应按同样方式明确风险，而不是依赖默认值。

### 2. allowlist：没开放的能力根本不可见

```ts
const READ_ACTIONS = new Set([
  "search_query",
  "search_enter",
  "search_submit",
  "set_status",
  "toggle_sort",
]);

const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  expose: (id) => READ_ACTIONS.has(id) || id.startsWith("approve@order:"),
});
```

`expose` 同时作用于 `describe` 与 `invoke`：

- `describe` 里看不到未开放能力；
- `invoke` 调用未开放 id → 协议错误 `CAPABILITY_NOT_EXPOSED`，不会交给 executor 碰运气。

函数式 allowlist 适合 `approve@order:*` 这类动态行内 id。数组写法适合稳定 id。

### 3. 行内动作折叠：42 行不等于 42 条审批能力

订单列表每一行都有审批按钮。如果原样暴露，能力清单会变成：

```text
approve@order:SO-1001
approve@order:SO-1002
...
```

Surface 与页面 Agent 共用 core 的折叠规则，把同类行内动作投影成一条模板：

```ts
{
  id: "approve@order",
  record: { param: "record", total: 42, offscreen: 0 },
}
```

`record` 是折叠模板自己的目标参数，由 `record.param` 统一声明；`inputSchema` 只描述
成员动作的额外参数。审批没有额外参数，所以这条能力不出现 `inputSchema`。如果成员动作
本身带参数（例如 `set_priority@order { level }`），`inputSchema` 里仍然只有 `level`，
目标行始终走 `record`，不会重复声明。

外部 Agent 调用：

```ts
await client.invoke("approve@order", { record: "SO-1001" });
```

Surface 在协议边界校验 record 是否属于当前可引用集合，然后拼回真实动作 id，
再交给同一个 executor。非法 record → `INVALID_REQUEST`，不弹确认、不碰业务。

屏幕外的行也可以按 id 引用：executor 会先滚动到目标、等待页面落定、复查可见性。

### 4. 页面侧确认：外部 Agent 不能自己批准自己

确认回调由业务页面提供：

```ts
const approval = createExternalApproval();

const bridge = installOrderSurface({
  registry: pling.registry,
  confirm: approval.confirm,
});
```

`createExternalApproval` 只是本案例的 demo 组件：它把一个 Promise 挂在 Vue 的
`shallowRef` 上，由 `<ExternalApprovalPanel>` 渲染「拒绝 / 允许本次」。
真实项目可以直接把它换成现有的审批弹窗、企业审批流或后端确认通道。

外部 Agent 的 `invoke("approve@order", ...)` 会一直等到页面侧做出决定：

- 拒绝 → `ExecResult` 里是 `PERMISSION_DENIED`；
- 允许 → executor 继续执行，返回成功回执与变更证据。

注意这是**业务页面里的确认**。外部 Agent 标签页没有这个按钮，也没有任何 API 可以替用户点头。

### 5. 协议错误与业务失败分层

```ts
// 协议层失败：能力没开放、版本不对、record 非法
{ ok: false, error: { code: "CAPABILITY_NOT_EXPOSED", message: "..." } }

// 业务层失败：权限拒绝、动作不可用、业务函数抛错
{ ok: true, result: { error: { code: "PERMISSION_DENIED", message: "..." } } }
```

这样外部客户端不会把“调用格式错了”和“业务拒绝了你”混成一种异常。

### 6. 传输层为什么不在框架里

`@plingjs/surface` 只负责**协议语义**。它不知道消息怎么到另一端。

案例使用 `BroadcastChannel`，因为它适合同一浏览器的两个标签页做验证：

```ts
const transport = createBroadcastTransport("pling.case041.surface");
```

生产环境可以换成：

- 浏览器扩展的 `postMessage`；
- MCP server 的 stdio / HTTP；
- 企业网关的受控 WebSocket；
- 原生 App WebView 的桥。

协议内核不关心这些传输，因此不会出现“每接一个客户端就重写一套权限逻辑”的情况。

---

## API 参考

### `createSurface(options)`

```ts
const surface = createSurface({
  registry,
  execute: (id, argsJson) => executor.execute(id, argsJson),
  app: "case041-order-admin",
  expose: (id) => READ_ACTIONS.has(id) || id.startsWith("approve@order:"),
});
```

| 选项 | 说明 |
| --- | --- |
| `registry` | 与页面 Agent 共用的能力注册表 |
| `execute` | 现有 executor 入口；不得在这里复制权限逻辑 |
| `app` | 可选应用标识 |
| `expose` | `string[]` 或 `(id) => boolean`；省略 = 当前全部能力，只适合本地调试 |

返回 `describe()` 与 `handle(request)`。`handle` 永不抛异常，未知输入一律 fail-closed。

### `describe`

请求：

```ts
{ protocol: "pling.surface/0.1", id: "req_01", method: "describe" }
```

返回能力清单与有界上下文：

```ts
{
  protocol: "pling.surface/0.1",
  app: "case041-order-admin",
  capabilities: [/* SurfaceCapability[] */],
  context: {
    page, regions, records, recordIds, recordIdsTotal,
    state, feedback, unavailable, recordsTotal,
    feedbackTotal, unavailableTotal,
  },
}
```

`context` 不是 DOM，也不是整个 store。它只包含开发者已经暴露的业务视图。

### `invoke`

请求：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req_02",
  method: "invoke",
  capability: "approve@order",
  input: { record: "SO-1001" },
}
```

成功响应里的 `result` 是现有 `ExecResult`，因此动作回执、结构化错误、变更证据与页面 Agent 完全同构。

### 协议错误码

| 码 | 含义 |
| --- | --- |
| `INVALID_REQUEST` | 包络不合法、缺 id / protocol、`input` 不是对象、record 非法 |
| `PROTOCOL_VERSION_UNSUPPORTED` | 协议版本不兼容 |
| `METHOD_NOT_SUPPORTED` | 未知方法 |
| `CAPABILITY_NOT_EXPOSED` | 能力不在 allowlist |
| `INTERNAL_ERROR` | 执行入口抛异常；已 fail-closed |

完整参数说明见 `website/reference/surface-protocol.md`。

---

## 如何验证

### 自动测试

```bash
pnpm --filter @plingjs/case-041-vue-order-surface typecheck
pnpm --filter @plingjs/case-041-vue-order-surface test
pnpm --filter @plingjs/case-041-vue-order-surface build
pnpm check
```

`test/surface-bridge.test.ts` 覆盖：

- `describe` 只返回 allowlist，删除 / 编辑 / 打电话完全不出现；
- 审批动作折叠成 `approve@order(record)`，上下文中仍能引用具体订单；
- 用户拒绝 → `PERMISSION_DENIED`，订单状态不变；
- 用户允许 → 订单状态真的变成「已通过」；
- 非法 record → `INVALID_REQUEST`，不弹确认、不改业务；
- 未暴露能力 → `CAPABILITY_NOT_EXPOSED`；
- `highestPending` 从 `records` 算出金额最高的待审批订单。

### 手动验收

1. 开业务页，再开外部 Agent 页；
2. 点任务 1，确认外部页给出的订单与业务页数据一致；
3. 点任务 2，业务页弹确认 → 先拒绝，外部页显示 `PERMISSION_DENIED`，订单不变；
4. 再点任务 2，业务页点「允许本次」→ 外部页成功，订单变「已通过」；
5. 点任务 3 / 4，观察筛选状态和结果数变化；
6. 查看外部页能力清单：没有删除、编辑、打电话。

---

## 已知限制

- **没有身份与委托凭证**：当前协议请求不带 Agent / 用户身份，不能单独承担高风险授权。
- **传输只是 demo**：`BroadcastChannel` 同源可达，生产必须换成带握手、鉴权、限流、断连的桥。
- **审批只在业务页面展示**：第三方 Agent 看不到业务页时，用户无法完成确认；下一步应把“确认请求”作为可转发的 challenge 展示到调用端，但批准仍必须由业务方可信通道签发凭证，不能让 Agent 自己回传 `approved: true`。
- **不能直接接进程外 Agent**：当前只演示同源两个标签页；Codex / Claude 等进程外 Agent 需要 MCP facade 或 loopback WebSocket 桥，不能直接访问 BroadcastChannel。
- **没有后端授权**：页面 allowlist 不是权限系统，最终写操作仍要由业务后端校验。
- **没有增量观察 / attach / handoff**：现在每次重新 `describe`；外部 Agent 也不能把步骤交给用户完成。
- **allowlist 只有能力 id 粒度**：还没有按租户、用户、Agent 厂商、金额或频率细分。
- **确认面板只展示动作与参数**：生产界面应继续做敏感字段脱敏、业务化文案和超时提示。
- **同源脚本仍可直接操作页面**：Surface 提高的是准确性与可审计性，不承诺阻止拥有 CDP 的客户端绕过它。

何时该用：你希望第三方 Agent **复用企业已声明的业务能力**，而不是靠截图、DOM 或视觉猜测去操作页面。
