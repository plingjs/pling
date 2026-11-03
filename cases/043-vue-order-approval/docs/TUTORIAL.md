# 可验证的一次性审批回执

> 目标读者：希望让用户自己的 Codex / Claude 操作企业页面，同时又不把“批准”停留在
> 浏览器本地布尔值的 frontend / platform 同学。
>
> 这一版建立在 042 的 MCP 闭环上。业务页面、能力声明与 executor 都没有重写；
> 变化集中在确认环节：用户允许后，页面必须向审批后端换取并消费一次性 receipt。

## 介绍

### 为什么 042 的页面本地确认还不够

042 的流程是：

```text
Agent invoke → 页面弹出确认 → 用户点允许 → executor 执行
```

这能防止 Agent 自己跳过真人点按钮，但批准结果只是页面进程里的一个布尔值。
审批后端、业务后端和审计系统无法独立回答：

- 这次批准是谁给的？
- 它绑定的是哪一个 request、哪一个能力、哪一条记录、哪一份参数？
- 它有没有被重放？
- 它是否过期？是否属于当前 Agent 会话？

043 把批准变成一个**可消费的短期凭据**。页面用户会话向后端 `grant` 一个 receipt，
再用同一个 receipt `consume`；消费成功才让 executor 继续。Agent 只收到
`pending_approval`，拿不到 token。

### 本案例的完整链路

```text
Codex / Claude
  │ pling_surface_invoke
  ▼
本地桥（127.0.0.1:5283）
  │ request + agentId/sessionId
  ▼
业务页（127.0.0.1:5282）
  │ approval_pending（description / args / expiresAt，无 token）
  ├──────────────────────────────────────────────▶ Agent 只能查 status
  │
  │ 真人点“允许本次”
  ▼
GET  /approval/session   ← HttpOnly + SameSite=Strict 用户会话 Cookie
POST /approval/grant     ← 返回 opaque token
POST /approval/consume   ← 校验绑定、未过期、未使用；成功后标记已消费
  │
  ▼
executor 执行真实业务动作 → Surface response → MCP status=done
```

### 刻意做出的边界

| 做 | 不做 |
| --- | --- |
| 页面用户会话换 receipt | Agent 不拿 token，也没有 approve / confirm 工具 |
| receipt 绑定 request / capability / record / argsHash / userId / agentId / sessionId / expiresAt | 不把批准做成“随便传一个 approved: true” |
| 后端只保存 token hash | 不在内存或日志里保存明文 token |
| 同一 receipt 只能消费一次 | 不把回执复用给下一笔操作 |
| 页面拒绝不请求 grant | 后端失败时业务动作不执行 |
| 显式 allowlist 只开放搜索 / 筛选 / 排序 / 审批 | 不开放删除、编辑、打电话 |

> **重要**：这是参考实现，不是生产身份系统。当前 demo 的绑定字段由页面提交，
> 审批后端只验证“同一份绑定被签发并消费一次”。生产环境还需要后端签发 challenge、
> 业务侧授权、真实用户认证、Agent 委托凭证、审计落库，并把 consume 与真实写操作
> 放进同一个事务。详见文末“已知限制”。

## 快速上手

### 1. 启动审批后端和业务页

```bash
pnpm install
pnpm --filter @plingjs/case-043-vue-order-approval dev
```

`dev` 会同时启动：

- 审批后端：`http://127.0.0.1:5284`
- 业务页：`http://localhost:5282/demo/`

页面顶部的“MCP 桥 · 等待 MCP server”是正常的：页面会持续重连，直到 Codex / Claude
拉起本地 MCP server。

如果只想单独启动一端：

```bash
pnpm --filter @plingjs/case-043-vue-order-approval approval
pnpm --filter @plingjs/case-043-vue-order-approval dev:page
```

### 2. 让 Codex 拉起 MCP server

先不要手动运行 `mcp-server.mjs`，否则它和 Codex 启动的第二个进程会争用 `5283` 端口。

```bash
codex mcp add pling-demo-043 -- \
  node cases/043-vue-order-approval/mcp-server.mjs
```

重启 Codex 会话后，业务页顶部应变成“MCP 桥 · 已连接”。

Claude Desktop 或其他 MCP 客户端使用相同命令，只是配置文件格式不同：

```json
{
  "mcpServers": {
    "pling-demo-043": {
      "command": "node",
      "args": ["<repo>/cases/043-vue-order-approval/mcp-server.mjs"]
    }
  }
}
```

### 3. 说一句真实任务

```text
用 pling-demo-043 MCP 描述当前订单页面，找出金额最高的待审批订单并审批它。
```

预期流程：

1. Agent 调用 `pling_surface_describe`，拿到 `approve@order(record)` 与订单记录；
2. Agent 调用 `pling_surface_invoke`，`input.record` 指向目标订单；
3. MCP 返回 `pending_approval`，包含 `reviewUrl`、`requestId`、`canApproveFromAgent: false`；
4. Agent 提醒用户回业务页面确认，不能声称自己已经批准；
5. 用户点“拒绝”：不请求审批后端，订单不变；
6. 用户点“允许本次”：页面先 `grant`，再 `consume`；
7. consume 成功后 executor 才执行，订单真的变成“已通过”；
8. Agent 调用 `pling_surface_approval_status` 得到 `done`。

### 4. 不装 Agent 也能验证

```bash
pnpm --filter @plingjs/case-043-vue-order-approval smoke
```

smoke 会启动真实的 stdio MCP server、loopback 桥和审批后端，并模拟一个页面：
页面拿到用户会话，签发并消费 receipt，成功后才回 Surface response。
脚本还会检查 MCP 输出里没有 `apr_` token。

## 详细功能

### 1. 页面侧仍然只多接一次

业务组件、`v-tool` / `v-record` 和页面里的 `<AgentDock>` 都不需要知道 receipt。
新增接线集中在 `demo/App.vue`：

```ts
const receiptClient = createApprovalReceiptClient();
const externalApproval = createExternalApproval({
  authorize: (request) => receiptClient.authorize(request),
});

installOrderSurface({
  registry: pi.registry,
  approval: externalApproval,
  transport: bridgeTransport,
});
```

`authorize` 返回 `true` 才放行；返回 `false`、抛错、超时都按拒绝处理。
业务 executor 的权限闸门没有第二套实现：仍然是 `createPolicy` → `approval.confirm`。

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

用户点“允许本次”后，`createApprovalReceiptClient`：

1. 调 `GET /approval/session`，拿到 HttpOnly 用户会话与 `userId`；
2. 对调用参数做 canonical JSON + SHA-256，得到 `argsHash`；
3. 生成随机 `challengeId`，拼出 `SurfaceApprovalChallenge`；
4. `POST /approval/grant`，后端保存绑定并返回 opaque token；
5. 立即 `POST /approval/consume`，后端逐字段比对并标记已消费；
6. 只有 consume 成功才返回 `true`。token 留在局部变量里，不写回 registry 或请求对象。

参数 hash 的对象键会排序，数组保持顺序；这样 `{a:1,b:2}` 与 `{b:2,a:1}` 语义相同。

### 3. receipt 绑定哪些字段

```ts
interface SurfaceApprovalBinding {
  challengeId: string;   // 本次挑战，只能签发一次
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

`SurfaceApprovalChallenge` 在此基础上再加 `description`、wire-safe `args` 和
`canApproveFromAgent: false`。**token 不属于这个类型**。

### 4. 审批后端的两个动作

`POST /approval/grant`：

- 要求有效用户会话 Cookie；
- 校验 `binding.userId` 与当前会话用户一致；
- 校验挑战未过期；
- 同一个 `challengeId` 不允许重复签发；
- 生成 `apr_...` 随机 token，只在响应里返回一次；
- 内存里只保存 token 的 SHA-256 hash。

`POST /approval/consume`：

- 通过 token hash 找到回执；
- 校验当前用户会话与 `binding.userId`；
- 校验未过期、未消费；
- 逐字段比对 `challengeId / requestId / capability / record / argsHash / userId / agentId / sessionId / expiresAt`；
- 全部一致才标记 `consumedAt` 并返回 `receiptId`。

### 5. 为什么 Agent 拿不到 token

token 只出现在两条 HTTP 响应里：

1. 页面 → 审批后端 `grant` 的响应；
2. 页面 → 审批后端 `consume` 的请求体。

它不会进入：

- `approval_pending` 消息；
- Surface response；
- WebSocket 桥消息；
- MCP 工具结果；
- `pling_surface_approval_status`；
- Agent 聊天历史。

桥只转发 pending 中的 `description / args / kind / expiresAt / flow` 等已知字段。
即使页面误传了 `token` 字段，桥也不会把它投影给 Agent。

### 6. agentId / sessionId 从哪里来

桥启动时生成一个本次 MCP 服务会话的 `sessionId`，并配置 `agentId`
（默认 `pling-local-mcp`）。每次请求包络额外带上：

```json
{ "agent": { "id": "pling-local-mcp", "sessionId": "mcp_..." } }
```

页面把它绑定进 receipt。这个字段当前只是 demo 标识，不是经过密码学验证的 Agent 身份。

## API 参考

### Surface 审批类型

`@plingjs/surface` 只新增传输无关类型，不包含 HTTP、Cookie 或 token 实现：

- `SurfaceApprovalBinding`：receipt 的不可变绑定字段；
- `SurfaceApprovalChallenge`：绑定 + 展示信息 + `canApproveFromAgent: false`。

传输、用户会话和后端验证仍由宿主决定。案件 043 的实现留在 `lib/` 与 `demo/surface/`，
没有污染协议内核。

### 审批后端端点

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `GET` | `/approval/session` | 建立 / 读取 demo 用户会话，设置 HttpOnly Cookie |
| `POST` | `/approval/grant` | 校验挑战并签发一次性 receipt token |
| `POST` | `/approval/consume` | 校验绑定并消费 receipt |
| `GET` | `/approval/health` | 本地健康检查 |

错误码：

| 码 | 含义 |
| --- | --- |
| `APPROVAL_SESSION_REQUIRED` | 没有有效用户会话 |
| `APPROVAL_NOT_FOUND` | receipt 不存在或 token 无效 |
| `APPROVAL_EXPIRED` | 挑战或 receipt 已过期 |
| `APPROVAL_ALREADY_USED` | receipt 已经被消费 |
| `APPROVAL_ALREADY_GRANTED` | 同一 challenge 已经签发过 |
| `APPROVAL_BINDING_MISMATCH` | 用户、记录、参数或其他绑定字段不一致 |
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
| `PLING_APPROVAL_PORT` | `5284` | 审批后端端口 |
| `PLING_SURFACE_BRIDGE_PORT` | `5283` | loopback 桥端口；smoke 用 `0` |
| `PLING_SURFACE_APP_URL` | `http://localhost:5282/demo/` | 允许连接的页面，也是 reviewUrl 基础 |
| `PLING_SURFACE_AGENT_ID` | `pling-local-mcp` | demo Agent 标识 |
| `VITE_PLING_BRIDGE_URL` | `ws://127.0.0.1:5283/surface` | 页面 WebSocket 地址 |
| `VITE_PLING_APPROVAL_PROXY_TARGET` | `http://127.0.0.1:5284` | Vite 的 /approval 代理目标 |

## 如何验证

### 自动测试

```bash
pnpm --filter @plingjs/case-043-vue-order-approval typecheck
pnpm --filter @plingjs/case-043-vue-order-approval test
pnpm --filter @plingjs/case-043-vue-order-approval build
pnpm --filter @plingjs/case-043-vue-order-approval smoke
pnpm check
```

覆盖点：

- 无用户会话 / 伪造 Cookie 不能 grant；
- 合法 grant + consume 一次成功；
- 第二次 consume 返回 `APPROVAL_ALREADY_USED`；
- 挑战或回执过期返回 `APPROVAL_EXPIRED`；
- 修改 request / capability / record / argsHash / agentId / sessionId / expiresAt 任何一项都返回 `APPROVAL_BINDING_MISMATCH`；
- 页面拒绝时不调用 authorize；
- authorize 失败时返回 `PERMISSION_DENIED`，订单不变；
- 桥与 MCP 输出里没有 receipt token；
- MCP 工具清单仍然只有三个，没有批准工具；
- 042 原有的 allowlist、行内折叠、敏感参数与审批行为继续通过。

### 手动验收

1. `pnpm --filter @plingjs/case-043-vue-order-approval dev`，打开 `http://localhost:5282/demo/`；
2. 在 Codex 中注册 MCP，让 Agent 审批金额最高的待审批订单；
3. 页面弹出确认后先点“拒绝”，让 Agent 查 status，确认订单仍是“待审批”；
4. 再发起一次，点“允许本次”，确认面板出现“正在校验一次性回执…”，随后订单真的变成“已通过”；
5. 让 Agent 查 status，应得到 `done`；
6. 关掉审批后端再试一次“允许本次”，确认面板报错、订单不变；
7. 打开浏览器 Network，确认 token 只在 `/approval/grant` 响应与 `/approval/consume` 请求中出现，不出现在 WebSocket / MCP 结果里。

重放、过期和逐字段绑定不一致更细的用例由自动测试覆盖，因为手动等待过期时间不稳定。

## 已知限制

- **demo 用户会话不是生产认证**：Cookie 只用于本地参考，没有登录、密码、MFA、风控或账号体系。
- **绑定由页面提交**：后端验证 grant 与 consume 是同一份绑定，但 demo 无法独立证明这份绑定等于真实业务动作。生产需要后端签发 challenge、业务授权 / 限额，或直接在后端事务里消费。
- **没有原子业务事务**：043 演示的是“consume 成功后才执行”的门禁。真实业务写操作必须与 consume 放在同一个后端事务，避免消费成功但业务失败。
- **没有 Agent 身份认证**：`agentId/sessionId` 是桥分配的本地标识，可以被替换成经过签名的委托凭证。
- **没有防 XSS**：拥有页面脚本执行权的攻击者仍能调用页面 API；HttpOnly 保护不了页面内发起的请求。
- **单页面连接**：第二个业务页会替换第一个；不要通过 `reviewUrl` 另开标签页确认。
- **内存存储**：审批后端重启后 receipt / 会话丢失；生产需要持久化、审计、限流与清理。
- **没有 CDP / Playwright 基准对照**：当前只证明“可验证批准”的协议闭环，不宣称成功率或 token 优势。

下一步应把页面提交的 challenge 改为后端签发，把 consume 与业务写操作事务化，并接入真实用户 / Agent 身份与审计。
