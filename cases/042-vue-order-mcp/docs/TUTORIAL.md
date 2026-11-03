# 进程外 Agent 与 MCP

> 目标读者：希望让用户自己的 Codex / Claude 操作企业页面，但不想把登录态、DOM 和数据库
> 一起交出去的 frontend / platform 同学。
>
> 这一版把 041 的“同源双标签页”推进到真正的进程外 Agent：页面只连本机 loopback 桥，
> Agent 只通过 stdio MCP 调用能力。审批仍由业务页面里的真人完成。

## 介绍

### 为什么需要 042

041 已经证明：企业页面可以把 `v-tool` / `v-record` 投影成 `describe / invoke`，外部客户端不需要
Vue 实例、store 或 DOM。但 041 的外部客户端仍是一个浏览器标签页，使用 `BroadcastChannel`，
离真实用户手里的 Codex / Claude 还差一层。

042 补上这层：

```text
业务页面（Vue + 现有 v-tool / v-record）
  │  Registry + executor
  ▼
页面传输（WebSocket，仅 127.0.0.1:5281）
  ▼
本地桥（SurfaceBridge）
  ▼  stdio MCP
Codex / Claude / 第三方 Agent
```

三件事保持不变：

- **能力只声明一次**：还是同一份 `v-tool` / `v-record`，没有给第三方重写一套工具；
- **执行只有一条路**：`invoke` 仍走现有 executor，确认、证据、可见性与权限不复制；
- **页面仍是最后一道确认**：Agent 没有 `approve` 工具，批准只能由业务页里的真人完成。

### 本案例刻意做出的边界

| 做 | 不做 |
| --- | --- |
| 显式 allowlist：搜索、筛选、排序、审批 | 不开放删除、编辑、打电话 |
| 同一个 `approve@order(record)` 模板 | 不把 42 行铺成 42 条工具 |
| MCP 返回 `pending_approval` + `reviewUrl` | 不给 Agent “代批准”或 “approved: true” 参数 |
| 页面 WebSocket 只绑 `127.0.0.1` | 不把桥暴露到局域网 / 公网 |
| 桥校验 Origin + token | 不把浏览器 Cookie / JWT 送进 Agent |
| 审批参数只回传 wire 层 `{{p:…}}` 代号 | 不把 executor 还原后的真实敏感值送出页面 |

它不是生产安全方案：没有签名委托凭证、后端审批凭据、多用户隔离、限流与审计落库。
这些在 `docs/SURFACE-01.md` 的 Control Plane 中明确列为后续工作。

## 快速上手

### 1. 启动业务页面

```bash
pnpm install
pnpm --filter @plingjs/case-042-vue-order-mcp dev
```

打开 `http://localhost:5280/demo/`。顶部会显示“MCP 桥 · 等待 MCP server”是正常的：
页面会每秒重连，直到本地 MCP server 启动。

### 2. 让 Codex 拉起 MCP server

先不要手动运行 `mcp-server.mjs`，否则 Codex 再启动第二个会撞 `5281` 端口。

```bash
codex mcp add pling-demo -- \
  node cases/042-vue-order-mcp/mcp-server.mjs
```

重启 Codex 会话后，它会以 stdio 拉起 MCP server。业务页顶部的状态随之变成“MCP 桥 · 已连接”。

如果是 Claude Desktop 或其他 MCP 客户端，注册命令相同，只是配置文件格式不同：

```json
{
  "mcpServers": {
    "pling-demo": {
      "command": "node",
      "args": ["<repo>/cases/042-vue-order-mcp/mcp-server.mjs"]
    }
  }
}
```

### 3. 说一句真实任务

在 Codex / Claude 里输入：

```text
用 pling-demo MCP 描述当前订单页面，找出金额最高的待审批订单并审批它。
```

预期流程：

1. Agent 调用 `pling_surface_describe`，拿到能力与 `context.records`；
2. Agent 调用 `pling_surface_invoke`，能力为 `approve@order`，`input.record` 为目标订单；
3. MCP 返回 `pending_approval`，包含 `description`、`reviewUrl`、`requestId`；
4. Agent 告诉用户“请回业务页面确认”，**不能**声称已经批准；
5. 用户在业务页面点“允许本次”；
6. Agent 调用 `pling_surface_approval_status`，拿到 `done` 与真实 `ExecResult`；
7. 订单状态真的变成“已通过”。

### 4. 不装 Agent 也能验证

```bash
pnpm --filter @plingjs/case-042-vue-order-mcp smoke
```

这个脚本会启动一个真实 MCP server、用 stdio 说 JSON-RPC、再模拟页面连上 loopback 桥。
它验证的是协议闭环，不验证 Codex 的对话体验。

## 详细功能

### 1. 页面侧只多接一条传输

业务代码仍然只有原来的订单组件和一个 `<AgentDock>`。新增的接入集中在 demo：

```ts
const bridgeTransport = createWebSocketTransport({
  url: import.meta.env.VITE_PLING_BRIDGE_URL,
  token: import.meta.env.VITE_PLING_BRIDGE_TOKEN,
  app: "case042-order-admin",
});

installOrderSurface({
  registry: pi.registry,
  approval: externalApproval,
  transport: bridgeTransport,
});
```

`installOrderSurface()` 做三件事：

- 用现有 executor 执行动作（和页面里 Agent 完全同一条路）；
- 用 `expose` 把当前 registry 收敛成只读 + 审批；
- 把 `approval_pending` 关联回当前 `requestId`，再把最终 response 发回桥。

`describe` 不占 invoke 队列：审批等待时，Agent 仍可以重新读取页面上下文。
`invoke` 串行处理，因为一次审批回调必须明确对应到唯一一条业务调用。

### 2. 桥只做协议转发

`lib/bridge.mjs` 的职责很窄：

- 监听 `127.0.0.1:5281`；
- 校验页面 Origin 与 URL token；
- 发送 `describe / invoke` 请求；
- 记录 `approval_pending`，返回可轮询的 `status`；
- 页面断开时让未完成请求明确失败。

它不读 DOM、不执行动作、不判断是否应该批准。这样页面内 Agent、MCP 和未来的扩展消息
可以共享同一个 `@plingjs/surface` 内核。

### 3. MCP 只有三个工具

```text
pling_surface_describe
pling_surface_invoke
pling_surface_approval_status
```

没有 `approve`、`confirm`、`allow` 工具。`approval_status` 只查询，不接受
`approved: true` 这类参数。MCP 的 `tools/list` 也有自动测试钉住这一点。

`pling_surface_invoke` 返回 pending 时的文本会明确要求 Agent：

- 展示 `reviewUrl` 与 `requestId`；
- 让用户回到已经打开的业务页面确认；
- 不要另开标签页（新页面会替换旧页面连接）；
- 不要声称已经批准；
- 用户处理后调用 `pling_surface_approval_status`。

### 4. 审批两阶段，不阻塞 MCP

```text
Agent invoke
  ↓
页面 confirm 回调触发
  ↓
页面发 approval_pending
  ↓
MCP 立即返回 { state: "pending_approval", approval: {...} }
  ↓
用户回业务页点“允许 / 拒绝”
  ↓
executor 继续执行
  ↓
页面发 response
  ↓
Agent 调 approval_status → { state: "done", response }
```

确认默认 120 秒超时，超时按拒绝处理。面板会显示过期时间；到期后 executor 得到
`PERMISSION_DENIED`，业务数据不变。

### 5. 敏感值不进入桥

执行器在确认前会把 `{{p:…}}` 还原成真值，这是业务执行所必需的。但桥只回传
调用方本来就知道的 wire 参数（例如 `{ record: "SO-1001" }`），不会回传还原后的手机号或证件号。
页面上的确认面板读取的是本地 `ConfirmRequest`，所以用户仍能核对真实业务信息。

这是“模型知道是什么、不知道具体值”的延续；生产环境还应由后端签发审批凭据，
而不是只依赖页面本地状态。

### 6. 本地桥的信任边界

- 只监听 `127.0.0.1`；
- WebSocket path 固定 `/surface`；
- 校验浏览器 Origin；
- 要求 URL token；
- 单页面连接；新页面会替换旧页面，并让旧页面的未完成请求失败；
- 单条消息限制 256 KiB。

默认 token `pling-demo-local` 是 demo 值，不是身份认证。生产至少需要：

- 绑定当前用户会话与 Agent 实例的短期委托凭证；
- 服务端签发 / 校验能力范围；
- 高风险操作的后端二次授权；
- 限流、审计落库、撤销与断开。

## API 参考

### MCP 工具

#### `pling_surface_describe`

输入：`{}`。返回 `SurfaceDescription` 的文本化 JSON。

#### `pling_surface_invoke`

```json
{
  "capability": "approve@order",
  "input": { "record": "SO-1001" }
}
```

返回两种状态：

- `pending_approval`：等待页面真人确认；
- `done`：页面已返回最终 `ExecResult`。

#### `pling_surface_approval_status`

```json
{ "requestId": "pling_xxx" }
```

返回 `state: "pending_approval" | "waiting" | "done" | "not_found"`。
`done` 里包含页面返回的 `SurfaceResponse`。

### 桥环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PLING_SURFACE_BRIDGE_PORT` | `5281` | loopback 端口；`0` 可让系统分配（smoke 用） |
| `PLING_SURFACE_APP_URL` | `http://localhost:5280/demo/` | 允许连接的页面，也是 `reviewUrl` 的基础 |
| `PLING_SURFACE_TOKEN` | `pling-demo-local` | URL token，仅 demo |

### 页面环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_PLING_BRIDGE_URL` | `ws://127.0.0.1:5281/surface` | loopback WebSocket 地址 |
| `VITE_PLING_BRIDGE_TOKEN` | `pling-demo-local` | 必须与 MCP server 一致 |

## 如何验证

### 自动测试

```bash
pnpm --filter @plingjs/case-042-vue-order-mcp typecheck
pnpm --filter @plingjs/case-042-vue-order-mcp test
pnpm --filter @plingjs/case-042-vue-order-mcp build
pnpm --filter @plingjs/case-042-vue-order-mcp smoke
pnpm check
```

覆盖点：

- 错误 Origin / token 被拒绝；
- `describe` 与 `invoke` 真实经过 WebSocket 转发；
- `pending_approval` 先返回，最终 response 后 `status` 才变 `done`；
- 页面断开返回 `PAGE_DISCONNECTED`；
- MCP 工具清单没有批准工具；
- pending 文本包含 `reviewUrl`、明确禁止声称已批准；
- 审批等待期间 `describe` 仍可用；
- 页面允许 / 拒绝后业务状态真的改变 / 不变；
- 已声明动作的 allowlist、行内折叠与页面 Agent 一致。

### 手动验收

1. 启动 `dev`，确认业务页顶部为“等待 MCP server”；
2. 在 Codex 中注册 MCP、重启会话，确认页面变“已连接”；
3. 让 Agent 描述页面，检查它能看到 `approve@order`，看不到删除 / 编辑 / 打电话；
4. 让 Agent 审批金额最高的待审批订单；
5. 在业务页先点“拒绝”，再让 Agent 查 status，确认订单不变；
6. 再发起一次并点“允许本次”，确认订单真的变成“已通过”；
7. 搜索、筛选、排序也应通过同一批能力生效；
8. 尝试让 Agent “自己批准”，确认它没有这个工具。

## 已知限制

- **没有生产级身份与授权**：URL token 只是本地 demo 防误连，不是用户 / Agent 身份。
- **没有签名审批凭据**：批准状态在浏览器与桥内完成，后端无法独立验证一次批准来自真人。
- **单页面连接**：第二个业务页会替换第一个；不要通过 `reviewUrl` 另开标签页确认。
- **没有委托凭证与后端二次授权**：高风险写操作上线前必须补上。
- **没有多租户、限流、审计落库**：桥重启后请求记录会丢失。
- **没有增量观察 / handoff / attach**：Agent 每次通过 `describe` 重新读上下文。
- **没有 CDP / Playwright 基准对照**：当前只证明协议闭环，不宣称 token 或成功率优势。
- **页面代码仍可能被拥有 CDP 的 Agent 绕过**：Surface 提供的是准确、可审计的能力路径，
  不是对底层浏览器的安全隔离。

下一步是把“页面确认”升级为后端可验证的短期审批凭据，并补上 Agent 身份、
能力范围与审计；在此之前，042 只适合本地演示和受控试点。
