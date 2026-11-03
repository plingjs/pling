# 薄 Node 网关：把模型密钥留在服务端

测试阶段，浏览器可以直连第三方模型；上线时不行。
密钥不能进浏览器，企业还要求鉴权、审计与限额。

`@plingjs/server` 就是这一层。它**不搬 agent 循环**：页面快照、动作选择、DOM 执行仍在浏览器，
网关只负责把模型请求安全地送出去。

```text
浏览器（Pling + 循环 + 页面动作）
  │  POST /api/llm/v1/chat/completions   ← 没有密钥
  ▼
@plingjs/server（密钥 / 鉴权 / 审计 / 限额）
  ▼
OpenAI 兼容模型服务
```

## 快速上手

### 1. 起网关

```ts
import { createPlingGateway, toNodeHandler } from "@plingjs/server";
import { createServer } from "node:http";

const gateway = createPlingGateway({
  upstream: {
    baseUrl: process.env.PLING_UPSTREAM_BASE_URL!,
    apiKey: process.env.PLING_UPSTREAM_API_KEY!,
  },
  model: "deepseek-chat",
  authorize: async ({ headers }) => {
    const user = await verifySession(headers.get("cookie"));
    return user ? { ok: true, user } : false;
  },
  onAudit: (event) => auditLog.write(event),
});

createServer(toNodeHandler(gateway)).listen(5192);
```

### 2. 浏览器只配路径

```ts
const pling = createPling({
  agent: {
    config: {
      baseUrl: "/api/llm/v1",
      model: "deepseek-chat",
      apiKey: "",
    },
  },
});
```

业务组件与 `<AgentDock />` 都不用改。`createOpenAiLlm` 会自动拼成
`/api/llm/v1/chat/completions`，请求格式与直连时一致。

### 3. 把 `/api/llm` 转到网关

开发期用 Vite 代理：

```ts
server: {
  proxy: {
    "/api/llm": {
      target: "http://localhost:5192",
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api\/llm/, ""),
    },
  },
}
```

生产环境换成你们的反向代理 / 网关路由。

案例 031 还把 `/api/auth` 代理到同一个 Node 进程：登录成功后由服务端设置
`HttpOnly; SameSite=Lax` 会话 Cookie，网关在每次模型请求中校验会话与精确的 `Origin`。
匿名模型请求返回 401，来源不匹配返回 403。案例默认账号是 `demo / 123456`，也可通过
`PLING_DEMO_USERNAME` 与至少 6 个字符的 `PLING_DEMO_PASSWORD` 覆盖；登录页会显示当前用户名和密码。
这是公开的单账号演示门禁，不适合保护公开部署。生产环境应把 `authorize` 接到现有身份提供方，并使用共享会话存储和 HTTPS。

## 鉴权：fail-closed

```ts
createPlingGateway({
  upstream,
  authorize: async ({ headers, request }) => {
    const session = await verifySession(headers.get("cookie"));
    if (!session) return false;
    return { ok: true, user: { id: session.userId, role: session.role } };
  },
});
```

**没配 `authorize` 且没显式 `allowAnonymous: true` 时，网关直接 503。**
忘记配置不能等于「谁都能用」。

如果上游是企业自己的模型网关、需要用户 JWT，而不是服务端 API key，
可以让鉴权钩子把用户 token 作为上游请求头带过去：

```ts
return { ok: true, user, headers: { authorization: `Bearer ${userToken}` } };
```

浏览器 cookie 不会自动转发给上游；需要什么，由 `authorize` 明确返回。

## 固定模型与白名单

```ts
createPlingGateway({
  upstream,
  model: "internal-chat",
  allowedModels: ["internal-chat", "internal-chat-mini"],
});
```

- `model` 存在时，忽略客户端请求里的 model；
- `allowedModels` 对最终模型再做一次白名单校验；
- 两者都没有时沿用客户端请求里的 model（适合内部可信前端）。

生产环境建议至少配一个。

## 审计只记元数据

```ts
onAudit: (event) => auditLog.write(event)
```

事件包含请求 id、时间、路径、模型、是否流式、状态、上游状态、耗时、字节数、用户与错误码。
**不包含 prompt / 回复正文**。

需要业务级审计时，在 `authorize` 里把用户信息带回来，再由 `onAudit` 落到你们自己的系统。

## 限额与超时

```ts
createPlingGateway({
  upstream,
  maxBodyBytes: 512 * 1024,
  timeoutMs: 30_000,
});
```

- 请求体超限：413，上游不会被调用；
- 上游在超时内没有返回响应头：504；
- 客户端取消：499，并向上游传播 abort。

超时只覆盖「等到上游响应头」。流式正文的长时间输出由浏览器侧
`createOpenAiLlm` 的空闲超时继续约束。

## 瞬时故障：有界重试

供应商偶尔返回 5xx、429，或在响应头到来前超时，不应该直接变成用户任务失败。
网关默认对这些瞬时故障重试 2 次：

```ts
createPlingGateway({
  upstream,
  retry: {
    maxRetries: 2,      // 0–5；0 等同 false
    baseDelayMs: 500,
    maxDelayMs: 4_000,
  },
});
```

- **会重试**：408 / 425 / 429 / 5xx、网络失败、等待响应头超时；
- **不会重试**：400 / 401 / 403 等确定性错误；
- **退避**：指数退避 + jitter；遵守 `Retry-After`，但不超过 `maxDelayMs`；
- **流式**：只在上游响应头到达前重试；一旦开始向浏览器透传，网关不再重放；
- **审计**：`attempts` 记录实际尝试次数，最终失败时 `retryable` 说明故障类型；
  预算用完时返回 `retryExhausted: true`。

网关与浏览器侧的 `createLlmChain` 都有重试。`@plingjs/agent` 会识别
`retryExhausted` 并停止客户端再重试，所以默认不会把两层的预算相乘。如果希望只保留
一层预算，也可以把另一层显式设为 `0`。

浏览器侧预算用同一组字段名配置（不填就是默认值）：

```bash
VITE_AGENT_MAX_RETRIES=3             # 最多重试次数，不含首次请求；0–5
VITE_AGENT_RETRY_BASE_DELAY_MS=500
VITE_AGENT_RETRY_MAX_DELAY_MS=4000
```

也可以用代码显式覆盖：

```ts
resolveAgentConfig({
  config: { retry: { maxRetries: 1, baseDelayMs: 300, maxDelayMs: 2_000 } },
});
```

`runtime.telemetry.summary()` 会报告 `retries` 与 `retryExhausted`；失败调用事件还会带
`status` / `retryable` / `retryExhausted` / `reason`，方便区分限流、超时与确定性错误。

## 流式

网关检测 `stream: true` 或上游的 `text/event-stream`，直接透传 body，
不缓冲、不改写。`onDelta` 收到的增量与直连一致。

## 其他运行时

`createPlingGateway()` 返回的是 Web 标准 `Request → Response` 处理器：

```ts
const response = await gateway.handle(request);
```

`toNodeHandler()` 只是给 `node:http` 的薄适配。Bun / Deno / Serverless / 现有框架
都可以直接接 `handle()`。

## 它不做什么

- 不跑 agent 循环；
- 不存会话记忆；
- 不做多租户密钥托管 / 计费 / 策略中心；
- 不自动转发 cookie；
- 不理解 `v-tool` 或页面动作。

## 上线清单

- 不启用 `allowAnonymous`，配置真实 `authorize` 并校验服务端会话；
- 固定 `model` 或配置 `allowedModels`；
- `onAudit` 落到企业日志 / 审计系统；
- 反向代理限制请求体大小与速率；
- 网关只在内网暴露；
- 密钥放 Secret 管理器，不进仓库 / 镜像 / 前端构建。

案例：`cases/031-vue-node-gateway`；参数见[参考](/reference/node-gateway)。
