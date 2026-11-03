# 薄 Node 网关参考

## `createPlingGateway(options)`

```ts
function createPlingGateway(options: PlingGatewayOptions): {
  handle(request: Request): Promise<Response>;
};
```

### `PlingGatewayOptions`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `upstream` | `string \| GatewayUpstream` | 必填 | OpenAI 兼容上游；字符串等价于 `{ baseUrl }` |
| `model` | `string` | 无 | 固定模型，覆盖客户端请求 |
| `allowedModels` | `readonly string[]` | 无 | 最终模型白名单 |
| `authorize` | `(ctx) => AuthDecision` | 无 | 鉴权钩子；缺失且未开匿名时 503 |
| `allowAnonymous` | `boolean` | `false` | 仅本地演示 / 内网可信环境 |
| `onAudit` | `(event) => void` | 无 | 审计出口；异常不影响请求 |
| `fetch` | `typeof fetch` | 全局 fetch | 注入传输层（测试 / 自定义） |
| `timeoutMs` | `number` | `60000` | 等待上游响应头；`0` 关闭 |
| `retry` | `false \| GatewayRetryOptions` | 重试 2 次 | 瞬时故障的有界重试 |
| `maxBodyBytes` | `number` | `1000000` | 请求体上限 |

### `GatewayRetryOptions`

```ts
interface GatewayRetryOptions {
  maxRetries?: number; // 默认 2，范围 0–5
  baseDelayMs?: number; // 默认 500
  maxDelayMs?: number; // 默认 4000
}
```

- 只重试 408 / 425 / 429 / 5xx、网络失败和等待响应头超时；
- 400 / 401 / 403 等确定性错误不重试；
- 使用指数退避 + jitter，遵守 `Retry-After`，但都受 `maxDelayMs` 约束；
- `retry: false` 等价于 `maxRetries: 0`；
- 流式请求只在上游响应头之前重试；开始透传后不会重放。

### `GatewayUpstream`

```ts
interface GatewayUpstream {
  baseUrl: string;
  apiKey?: string;
  headers?: Record<string, string>;
}
```

- 只支持 `http:` / `https:`；
- 不允许内嵌用户名 / 密码、query 或 hash；
- `baseUrl` 已以 `/chat/completions` 结尾时不会重复拼接。

### `GatewayAuthContext`

```ts
interface GatewayAuthContext {
  request: Request;
  headers: Headers;
  path: string;
}
```

### `GatewayAuthDecision`

```ts
type GatewayAuthDecision =
  | boolean
  | { ok: true; user?: unknown; headers?: Record<string, string> }
  | { ok: false; status?: number; message?: string };
```

- `true` / `false`：直接放行 / 拒绝；
- `ok: true`：可附带审计用 `user` 与上游请求头；
- `ok: false`：默认 403，可指定 `status`。

### 路由

| 请求 | 行为 |
| --- | --- |
| `POST .../chat/completions` | 代理到上游 `/chat/completions` |
| `GET .../health` | `{ ok: true, service: "pling-gateway" }` |
| 其他路径 | 404 |
| 非 POST（chat 路径） | 405 |

前缀任意：`/v1`、`/api/llm/v1`、`/internal/llm/v1` 都可以；
客户端只需要让 `baseUrl` 与代理前缀对上。

## `toNodeHandler(gateway)`

```ts
function toNodeHandler(gateway: PlingGateway): (req, res) => Promise<void>;
```

给 `node:http` 的适配器。它把 Node 请求转成 Web `Request`，再把 Web `Response`
写回 Node 响应，支持流式与 backpressure。

其他运行时直接调用 `gateway.handle()` 即可。

## `GatewayAuditEvent`

```ts
interface GatewayAuditEvent {
  requestId: string;
  at: string;
  method: string;
  path: string;
  model?: string;
  stream: boolean;
  status: number;
  upstreamStatus?: number;
  attempts?: number;
  durationMs: number;
  bytesIn: number;
  bytesOut?: number;
  user?: unknown;
  error?: string;
  retryable?: boolean;
  retryExhausted?: boolean;
}
```

`attempts` 表示实际访问上游的次数；健康检查 / 鉴权失败时没有上游请求，因此缺省。
`retryable` 只在最终失败时出现；重试预算用完时还会带 `retryExhausted: true`。
审计不包含 prompt、回复正文或密钥。流式请求在返回响应头时记录，`bytesOut` 可能缺省。

## 错误响应

```json
{
  "error": {
    "code": "UPSTREAM_TIMEOUT",
    "message": "上游超时（30000ms/次，已尝试 3 次）",
    "requestId": "…",
    "retryable": true,
    "attempts": 3,
    "retryExhausted": true
  }
}
```

`retryable` 只说明故障类型是否瞬时。`retryExhausted` 表示网关自己的预算已经用完；
`@plingjs/agent` 会据此停止浏览器侧重试。两层重试（网关与浏览器 `createLlmChain`）都有上限；
如果希望只保留一层预算，把另一层显式设为 `0`。

### 浏览器侧重试预算

浏览器侧 `@plingjs/agent` 的预算与网关字段同名，通过环境变量或
`resolveAgentConfig({ config: { retry } })` 配置：

| 字段 | 环境变量 | 默认 | 说明 |
| --- | --- | --- | --- |
| `maxRetries` | `VITE_AGENT_MAX_RETRIES` | `3` | 不含首次请求；范围 0–5，0 = 关闭 |
| `baseDelayMs` | `VITE_AGENT_RETRY_BASE_DELAY_MS` | `500` | 指数退避基数 |
| `maxDelayMs` | `VITE_AGENT_RETRY_MAX_DELAY_MS` | `4000` | 单次退避上限，不能小于基数 |

```ts
interface AgentRetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}
```

`TelemetrySummary` 提供 `retries`（实际发生的重试次数）与 `retryExhausted`
（预算耗尽后失败的调用数）。失败的 `LlmCallEvent` 还带 `status` / `retryable` /
`retryExhausted` / `reason`；`reason` 已截断，不包含 prompt 或回复正文。

| HTTP | code | 触发 |
| --- | --- | --- |
| 400 | `INVALID_JSON` / `INVALID_BODY` | 请求体不合法 |
| 400 | `MODEL_REQUIRED` / `MODEL_NOT_ALLOWED` | 模型缺失 / 不在白名单 |
| 401 / 403 | `UNAUTHORIZED` | 鉴权拒绝 |
| 404 | `NOT_FOUND` | 路径不是 chat / health |
| 405 | `METHOD_NOT_ALLOWED` | 非 POST |
| 413 | `PAYLOAD_TOO_LARGE` | 超过 `maxBodyBytes` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 非 application/json |
| 499 | `CLIENT_ABORTED` | 客户端取消 |
| 500 | `AUTHORIZE_FAILED` / `GATEWAY_INTERNAL` | 钩子或内部错误 |
| 502 | `UPSTREAM_UNAVAILABLE` / `UPSTREAM_ERROR` | 网络失败 / 上游非 2xx |
| 503 | `GATEWAY_MISCONFIGURED` | 未配置鉴权 |
| 503 | `UPSTREAM_RATE_LIMITED` | 上游 429 且重试耗尽 |
| 504 | `UPSTREAM_TIMEOUT` | 上游超时 |

上游错误正文不会回传浏览器；错误里只保留状态码与固定 code。

## 响应头

- `x-pling-request-id`：每次请求的 id，与审计事件一致；
- 非流式：`cache-control: no-store`；
- 流式：`cache-control: no-cache`、`x-accel-buffering: no`。

案例：`cases/031-vue-node-gateway`；用法见[指南](/guide/node-gateway)。
