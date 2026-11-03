# 后端签发的一次性审批回执

> 目标读者：希望让用户自己的 Codex / Claude 操作企业页面，同时又不把“批准”停留在
> 浏览器本地布尔值的 frontend / platform 同学。
>
> 044 建立在 042 的 MCP 闭环和 043 的一次性回执上。业务页面、能力声明与 executor
> 都没有重写；这次只改变审批挑战由谁签发、绑定由谁保管。

## 介绍

### 从 042 到 044

042 的确认流程是：

```text
Agent invoke → 页面弹出确认 → 用户点允许 → executor 执行
```

这能防止 Agent 自己跳过真人点按钮，但批准结果只是页面进程里的布尔值。

043 把批准变成一次性回执：页面向审批后端换取 opaque token，再立即消费。
这解决了重放、过期和“同一次批准只能使用一次”，但 challengeId 和绑定仍由页面生成后提交。
审批后端只能验证“同一份页面提交的绑定被签发并消费了一次”，不能证明这份 challenge
确实由后端签发，也不能阻止页面在 grant 时换一套绑定。

044 把顺序改成：

```text
页面提交 challenge 草稿
  → 后端生成 challengeId / challengeToken，保存绑定
  → 页面只拿到可展示的挑战视图
  → 用户允许后，页面用 challengeId + challengeToken 换 receipt
  → 页面消费 receipt
  → executor 执行
```

### 本案例的完整链路

```text
Codex / Claude
  │ pling_surface_invoke
  ▼
本地桥（127.0.0.1:5201）
  │ request + agentId/sessionId
  ▼
业务页（127.0.0.1:5200）
  │ approval_pending（无 token）
  ├──────────────────────────────────────────────▶ Agent 只能查 status
  │
  │ 展示确认面板前
  ▼
GET  /approval/session   ← HttpOnly + SameSite=Strict 用户会话
POST /approval/challenge ← 后端生成 challengeId / challengeToken，保存绑定
  │
  │ 用户点“允许本次”
  ▼
POST /approval/grant     ← challengeId + challengeToken → opaque receipt token
POST /approval/consume   ← token + challengeId → 一次消费
  │
  ▼
executor 执行真实业务动作 → Surface response → MCP status=done
```

### 刻意做出的边界

| 做 | 不做 |
| --- | --- |
| 后端生成 challengeId / challengeToken | 页面不再自己拼 challengeId |
| 后端保存 request / capability / record / argsHash / user / agent / session / expiry | grant / consume 不接受页面重新提交的绑定 |
| 页面只拿 challengeId 和过期时间展示 | challengeToken 不进入面板、Surface、桥或聊天历史 |
| receipt 只能消费一次 | 不把回执复用给下一笔操作 |
| 页面拒绝不请求 grant | 后端失败时业务动作不执行 |
| 显式 allowlist 只开放搜索 / 筛选 / 排序 / 审批 | 不开放删除、编辑、打电话 |

> **重要**：这是参考实现，不是生产身份系统。后端现在掌握了 challenge 的签发与绑定，
> 但页面提交的仍是“草稿”，后端还无法独立证明这份草稿对应真实业务动作。生产环境还需要
> 真实登录态、业务授权 / 限额、Agent 委托凭证、审计落库，并把 consume 与真实写操作
> 放进同一个事务。详见文末“已知限制”。

## 快速上手

### 1. 启动审批后端和业务页

```bash
pnpm install
pnpm --filter @plingjs/case-044-vue-order-approval-issued dev
```

`dev` 会同时启动：

- 审批后端：`http://127.0.0.1:5202`
- 业务页：`http://localhost:5200/demo/`

页面顶部的“MCP 桥 · 等待 MCP server”是正常的：页面会持续重连，直到 Codex / Claude
拉起本地 MCP server。

如果只想单独启动一端：

```bash
pnpm --filter @plingjs/case-044-vue-order-approval-issued approval
pnpm --filter @plingjs/case-044-vue-order-approval-issued dev:page
```

### 2. 让 Codex 拉起 MCP server

先不要手动运行 `mcp-server.mjs`，否则它和 Codex 启动的第二个进程会争用 `5201` 端口。

```bash
codex mcp add pling-demo-044 -- \
  node cases/044-vue-order-approval-issued/mcp-server.mjs
```

重启 Codex 会话后，业务页顶部应变成“MCP 桥 · 已连接”。

Claude Desktop 或其他 MCP 客户端使用相同命令，只是配置文件格式不同：

```json
{
  "mcpServers": {
    "pling-demo-044": {
      "command": "node",
      "args": ["<repo>/cases/044-vue-order-approval-issued/mcp-server.mjs"]
    }
  }
}
```

### 3. 说一句真实任务

```text
用 pling-demo-044 MCP 描述当前订单页面，找出金额最高的待审批订单并审批它。
```

预期流程：

1. Agent 调用 `pling_surface_describe`，拿到 `approve@order(record)` 与订单记录；
2. Agent 调用 `pling_surface_invoke`，`input.record` 指向目标订单；
3. MCP 返回 `pending_approval`，包含 `reviewUrl`、`requestId`、`canApproveFromAgent: false`；
4. 页面先向后端申请 challenge；确认面板出现后显示后端签发的 `challenge` 编号；
5. 用户点“拒绝”：不请求 grant，订单不变；
6. 用户点“允许本次”：页面先 `grant`，再 `consume`；
7. consume 成功后 executor 才执行，订单真的变成“已通过”；
8. Agent 调用 `pling_surface_approval_status` 得到 `done`。

### 4. 不装 Agent 也能验证

```bash
pnpm --filter @plingjs/case-044-vue-order-approval-issued smoke
```

smoke 会启动真实的 stdio MCP server、loopback 桥和审批后端，并模拟一个页面：
页面用用户会话让后端签发 challenge，再 grant / consume receipt，成功后才回 Surface response。
脚本还会检查 MCP 输出里没有 `apx_` 或 `apr_` token。

## 详细功能

### 1. 页面侧只多两个回调

业务组件、`v-tool` / `v-record` 和页面里的 `<AgentDock>` 都不需要知道 receipt。
新增接线集中在 `demo/App.vue`：

```ts
const receiptClient = createApprovalReceiptClient();
const externalApproval = createExternalApproval({
  prepare: (request) => receiptClient.prepare(request),
  authorize: (request) => receiptClient.authorize(request),
});

installOrderSurface({
  registry: pi.registry,
  approval: externalApproval,
  transport: bridgeTransport,
});
```

`prepare` 在确认面板展示前拿到后端 challenge；`authorize` 返回 `true` 才放行。
返回 `false`、抛错、超时都按拒绝处理。业务 executor 的权限闸门没有第二套实现：
仍然是 `createPolicy` → `approval.confirm`。

### 2. 一次调用在页面侧发生什么

`installOrderSurface` 从 Surface 请求里取出调用上下文：

```ts
{
  requestId,   // 桥侧请求 id，用于关联 pending / status
  capability,  // describe 暴露的 id，例如 approve@order
  record,      // 折叠动作的目标行，例如 SO-1001
  agentId,     // 桥分配的调用方标识
  sessionId,   // 本次 MCP 会话标识
}
```

然后 `createApprovalReceiptClient`：

1. 调 `GET /approval/session`，拿到 HttpOnly 用户会话与 `userId`；
2. 对调用参数做 canonical JSON + SHA-256，得到 `argsHash`；
3. 把 `requestId / capability / record / argsHash / agentId / sessionId / expiresAt`
   作为草稿提交到 `POST /approval/challenge`；
4. 后端生成 `challengeId`、`challengeToken`，保存绑定并返回；
5. 页面只把 `challengeId / expiresAt` 放进确认面板；
6. 用户点“允许本次”后，页面用 `challengeId + challengeToken` 请求 `POST /approval/grant`；
7. 后端从自己的 challenge 记录生成 receipt，返回 `apr_...` token；
8. 页面立即 `POST /approval/consume`，只带 token 和 challengeId；
9. 只有 consume 成功才返回 `true`。token 留在模块内存里，不写回 registry 或请求对象。

参数 hash 的对象键会排序，数组保持顺序；这样 `{a:1,b:2}` 与 `{b:2,a:1}` 语义相同。

### 3. challenge 与 receipt 绑定哪些字段

`SurfaceApprovalBinding` 仍由协议包提供，但 044 中**只有后端会构造它**：

```ts
interface SurfaceApprovalBinding {
  challengeId: string;   // 后端生成，只能签发一次
  requestId: string;     // 对应哪一次 Surface invoke
  capability: string;    // 哪个能力
  record: string | null; // 折叠动作的哪一行
  argsHash: string;      // 调用参数的 SHA-256
  userId: string;        // 哪个页面用户批准
  agentId: string;       // 哪个 Agent
  sessionId: string;     // 哪次 Agent 会话
  expiresAt: number;     // 何时失效
}
```

后端在 `createChallenge` 时把这份绑定存进 challenge 记录；grant 和 consume 只引用
challengeId / token，不再从请求体接收绑定。因此页面无法在签发之后换掉记录或参数 hash。

### 4. 审批后端的三个动作

`POST /approval/challenge`：

- 要求有效用户会话 Cookie；
- 校验草稿字段与 `argsHash` 格式；
- 用当前会话的 `userId` 覆盖页面提供的用户；
- 生成 `apc_...` challengeId 和 `apx_...` challengeToken；
- 把最终 `expiresAt` 压到服务端 challenge TTL 以内；
- 只保存 challengeToken 的 SHA-256 hash，返回 challengeId / challengeToken / expiresAt。

`POST /approval/grant`：

- 要求有效用户会话 Cookie；
- 用 challengeId 找服务端 challenge，并校验 challengeToken hash；
- 校验挑战属于当前用户、未过期、未签发；
- 从**服务端保存的绑定**生成 `apr_...` receipt token，只返回一次；
- 同一个 challenge 只能 grant 一次。

`POST /approval/consume`：

- 通过 token hash 找到回执；
- 校验当前用户、challengeId、challenge 与回执的关联；
- 校验未过期、未消费；
- 全部一致才标记 `consumedAt`。

### 5. 为什么 Agent 拿不到 token

challengeToken 只出现在页面与审批后端的 HTTP 响应/请求里；receipt token 只出现在
`/grant` 响应与 `/consume` 请求里。它们不会进入：

- `approval_pending` 消息；
- Surface response；
- WebSocket 桥消息；
- MCP 工具结果；
- `pling_surface_approval_status`；
- Agent 聊天历史；
- 确认面板展示（面板只显示 challengeId）。

桥只转发 pending 中的 `description / args / kind / expiresAt / flow` 等已知字段。
即使页面误传了 token 字段，桥也不会把它投影给 Agent。

### 6. agentId / sessionId 从哪里来

桥启动时生成一个本次 MCP 服务会话的 `sessionId`，并配置 `agentId`
（默认 `pling-local-mcp`）。每次请求包络额外带上：

```json
{ "agent": { "id": "pling-local-mcp", "sessionId": "mcp_..." } }
```

页面把它们作为 challenge 草稿的一部分提交。后端保存并绑定，但当前它们只是 demo 标识，
不是经过密码学验证的 Agent 身份。

## API 参考

### 页面侧 `createApprovalReceiptClient`

```ts
const client = createApprovalReceiptClient({ baseUrl?: string, fetch?: typeof fetch });

// 在展示确认面板前调用；返回只含 challengeId / expiresAt 的视图。
await client.prepare(request): Promise<ApprovalChallengeView>;

// 用户允许后调用；内部完成 grant → consume，成功才返回 true。
await client.authorize(request): Promise<boolean>;
```

`ApprovalChallengeView` 只有 `challengeId` 和 `expiresAt`。challengeToken、receipt token、
receiptId 都不暴露给页面 UI。

### 页面侧 `createExternalApproval`

```ts
const approval = createExternalApproval({
  timeoutMs?: number,
  prepare?: (request) => Promise<ApprovalChallengeView>,
  authorize?: (request) => Promise<boolean>,
});
```

`prepare` 失败时直接按拒绝处理，不出现可确认状态；`authorize` 失败时业务动作不执行。

### 审批后端端点

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `GET` | `/approval/session` | 建立 / 读取 demo 用户会话，设置 HttpOnly Cookie |
| `POST` | `/approval/challenge` | 后端签发 challenge，保存绑定 |
| `POST` | `/approval/grant` | 校验 challenge，签发一次性 receipt token |
| `POST` | `/approval/consume` | 校验 challenge / 用户 / 过期 / 重放并消费 receipt |
| `GET` | `/approval/health` | 本地健康检查 |

错误码：

| 码 | 含义 |
| --- | --- |
| `APPROVAL_SESSION_REQUIRED` | 没有有效用户会话 |
| `APPROVAL_NOT_FOUND` | challenge / receipt 不存在，或 token 无效 |
| `APPROVAL_EXPIRED` | challenge 或 receipt 已过期 |
| `APPROVAL_ALREADY_USED` | receipt 已经被消费 |
| `APPROVAL_ALREADY_GRANTED` | 同一 challenge 已经签发过 |
| `APPROVAL_BINDING_MISMATCH` | 用户、challenge 或回执关联不一致 |
| `APPROVAL_INVALID_REQUEST` | 请求格式 / 字段不合法 |

### MCP 工具

仍然只有三个：

- `pling_surface_describe`：读取能力与有界上下文；
- `pling_surface_invoke`：调用能力，写操作返回 `pending_approval`；
- `pling_surface_approval_status`：查询最终结果。

没有 `approve`、`confirm`、`allow` 工具。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PLING_APPROVAL_HOST` | `127.0.0.1` | 审批后端监听地址 |
| `PLING_APPROVAL_PORT` | `5202` | 审批后端端口 |
| `PLING_SURFACE_BRIDGE_PORT` | `5201` | loopback 桥端口；smoke 用 `0` |
| `PLING_SURFACE_APP_URL` | `http://localhost:5200/demo/` | 允许连接的页面，也是 reviewUrl 基础 |
| `PLING_SURFACE_AGENT_ID` | `pling-local-mcp` | demo Agent 标识 |
| `VITE_PLING_BRIDGE_URL` | `ws://127.0.0.1:5201/surface` | 页面 WebSocket 地址 |
| `VITE_PLING_APPROVAL_PROXY_TARGET` | `http://127.0.0.1:5202` | Vite 的 /approval 代理目标 |

## 如何验证

### 自动测试

```bash
pnpm --filter @plingjs/case-044-vue-order-approval-issued typecheck
pnpm --filter @plingjs/case-044-vue-order-approval-issued test
pnpm --filter @plingjs/case-044-vue-order-approval-issued build
pnpm --filter @plingjs/case-044-vue-order-approval-issued smoke
pnpm check
```

覆盖点：

- challenge 由后端生成，页面传入的 challengeId / userId 被忽略；
- 无用户会话或伪造 Cookie 不能签发 challenge；
- 合法 challenge → grant → consume 一次成功；
- 第二次 consume 返回 `APPROVAL_ALREADY_USED`；
- challenge 和 receipt 分别过期时返回 `APPROVAL_EXPIRED`；
- challengeToken 错误、用户不匹配、challengeId 不匹配全部 fail-closed；
- grant 不接受页面自带绑定，回执绑定来自后端保存的 challenge；
- 页面拒绝时不调用 authorize；
- prepare 失败时确认面板不进入可确认状态；
- 页面 authorize 失败时返回 `PERMISSION_DENIED`，订单不变；
- 桥与 MCP 输出里没有 `apx_` / `apr_` token；
- MCP 工具清单仍然只有三个，没有批准工具；
- 042 / 043 原有的 allowlist、行内折叠、敏感参数与审批行为继续通过。

### 手动验收

1. `pnpm --filter @plingjs/case-044-vue-order-approval-issued dev`，打开 `http://localhost:5200/demo/`；
2. 在 Codex 中注册 MCP，让 Agent 审批金额最高的待审批订单；
3. 页面弹出确认后，确认面板出现“challenge: apc_...”；
4. 先点“拒绝”，让 Agent 查 status，确认订单仍是“待审批”；
5. 再发起一次，点“允许本次”，确认面板出现“正在校验一次性回执…”，随后订单真的变成“已通过”；
6. 让 Agent 查 status，应得到 `done`；
7. 关掉审批后端再试一次“允许本次”，确认面板报错、订单不变；
8. 打开浏览器 Network，确认 `apx_` 只出现在 `/challenge` 响应与 `/grant` 请求，
   `apr_` 只出现在 `/grant` 响应与 `/consume` 请求，不出现在 WebSocket / MCP 结果里。

重放、过期和 challenge 绑定篡改更细的用例由自动测试覆盖，因为手动等待过期时间不稳定。

## 已知限制

- **challenge 草稿仍由页面提交**：后端现在掌握 challenge 的签发与绑定，但还不能独立证明这份草稿等于真实业务动作。生产需要业务后端授权 / 限额，或由业务后端直接签发挑战。
- **demo 用户会话不是生产认证**：Cookie 只用于本地参考，没有登录、密码、MFA、风控或账号体系。
- **没有原子业务事务**：044 演示的是“consume 成功后才执行”的门禁。真实业务写操作必须与 consume 放在同一个后端事务，避免消费成功但业务失败。
- **没有 Agent 身份认证**：`agentId/sessionId` 是桥分配的本地标识，可以被替换成经过签名的委托凭证。
- **没有防 XSS**：拥有页面脚本执行权的攻击者仍能调用页面 API；HttpOnly 保护不了页面内发起的请求。
- **单页面连接**：第二个业务页会替换第一个；不要通过 `reviewUrl` 另开标签页确认。
- **内存存储**：审批后端重启后 challenge / receipt / 会话丢失；生产需要持久化、审计、限流与清理。
- **没有 CDP / Playwright 基准对照**：当前只证明“后端签发批准”的协议闭环，不宣称成功率或 token 优势。

下一步应把 challenge 的签发接到业务后端授权，把 consume 与业务写操作事务化，并接入真实用户 / Agent 身份与审计。
