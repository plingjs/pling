# 薄 Node 网关

> 前置：了解 `<AgentDock>`、模型配置与 `createOpenAiLlm`；有一个 OpenAI 兼容的模型服务。

## 1. 介绍

测试阶段可以直接从浏览器连第三方模型：改 `.env.local`、开 Vite 代理，最快。
但只要准备上线，就会遇到四个问题：

1. **密钥**：放在浏览器里等于公开；
2. **CORS**：第三方服务不一定允许浏览器跨域；
3. **鉴权与审计**：企业要求「谁、什么时候、用了哪个模型、花了多少 token」；
4. **限额**：不能让浏览器随意指定昂贵模型或塞进超大请求。

`@plingjs/server` 就是为这四件事准备的薄层。它**不搬 agent 循环**：
页面快照、动作选择、DOM 执行仍然在浏览器；网关只负责把模型请求安全地送出去。

```text
浏览器（循环 + 快照 + 动作执行）
  │  /api/llm/v1/chat/completions
  ▼
@plingjs/server（密钥 / 鉴权 / 审计 / 限额）
  ▼
模型服务
```

## 2. 快速上手

### 2.1 配置服务端

```bash
cd cases/031-vue-node-gateway
cp .env.gateway.example .env.gateway
```

```ini
PLING_UPSTREAM_BASE_URL=https://api.deepseek.com/v1
PLING_UPSTREAM_API_KEY=sk-...
PLING_MODEL=deepseek-chat
PLING_GATEWAY_PORT=5192

# 案例 031 的本地单账号登录
PLING_DEMO_USERNAME=demo
PLING_DEMO_PASSWORD=123456
PLING_DEMO_ORIGIN=http://localhost:5191
PLING_SESSION_COOKIE_SECURE=0
PLING_GATEWAY_HOST=127.0.0.1
```

`.env.gateway` 只在 Node 进程里读取，不进入浏览器构建，也不提交。默认账号是 `demo / 123456`，密码可设置为至少 6 个字符；登录页会显示当前配置的用户名和密码。网关始终拒绝匿名模型请求。

### 2.2 启动

```bash
pnpm dev
```

它会同时起：

- 5191：Vite 页面；
- 5192：登录会话与模型网关。

网关默认只监听本机回环地址。生产环境放在反向代理后时，按容器 / 网络拓扑显式设置 `PLING_GATEWAY_HOST`。

打开 `http://localhost:5191/demo/`，登录页会显示当前配置的用户名和密码。默认使用 `demo / 123456` 登录，再点右下角助手并发一句跨页任务。
这是公开的演示账号，只用于本地体验；不要把登录门禁当作公开部署的安全边界。

浏览器通过同源 `/api/auth/login` 登录。服务端只保存会话 token 的 SHA-256 摘要，并用
`HttpOnly; SameSite=Lax` Cookie 返回随机会话；每次 `/api/llm` 请求都会重新校验 Cookie 和
精确的 `Origin`。未登录返回 401，来源不匹配返回 403，短时间多次输错密码会返回 429。
Cookie 默认 8 小时过期，退出登录会立即撤销服务端会话。

### 2.3 浏览器侧配置

浏览器只认路径与模型名：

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

`createOpenAiLlm` 会自动拼成 `/api/llm/v1/chat/completions`，请求结构与直连时完全一样。
业务组件不需要改，`<AgentDock />` 也不需要改。

## 3. 详细功能

### 3.1 服务端密钥

```ts
const gateway = createPlingGateway({
  upstream: {
    baseUrl: process.env.PLING_UPSTREAM_BASE_URL,
    apiKey: process.env.PLING_UPSTREAM_API_KEY,
  },
});
```

网关会把密钥放进上游的 `Authorization: Bearer ...`。响应里不会出现它；
上游报错时也只返回状态码与固定错误码，不回传上游正文。

### 3.2 鉴权钩子

生产环境不要用 `allowAnonymous`。给一个 `authorize`：

```ts
const gateway = createPlingGateway({
  upstream,
  authorize: async ({ headers }) => {
    const session = await verifySession(headers.get("cookie"));
    if (!session) return false;
    return { ok: true, user: { id: session.userId, role: session.role } };
  },
});
```

返回 `false` / `{ ok: false }` 一律拒绝。**没配 `authorize` 且没显式 `allowAnonymous: true` 时，
网关返回 503** —— 忘记配置不能等于「谁都能用」。

如果上游是企业自己的模型网关、需要用户 JWT 而不是服务端 API key，可以让 `authorize`
把用户 token 作为上游请求头带过去：

```ts
return { ok: true, user, headers: { authorization: `Bearer ${userToken}` } };
```

鉴权返回的 headers 会覆盖网关默认头。浏览器 cookie 不会自动转发给上游。

### 3.3 固定模型与白名单

```ts
createPlingGateway({
  upstream,
  model: "internal-chat",
  allowedModels: ["internal-chat", "internal-chat-mini"],
});
```

- `model` 存在时，忽略客户端请求里的 model；
- `allowedModels` 对最终模型再做一次白名单校验；
- 两者都没有时，沿用客户端请求里的 model（适合内部可信前端）。

### 3.4 审计

```ts
createPlingGateway({
  upstream,
  onAudit: (event) => auditLog.write(event),
});
```

事件包含请求 id、时间、路径、模型、是否流式、状态、上游状态、耗时、字节数、用户与错误码。
**不含 prompt / 回复正文**。需要业务级审计时，在 `authorize` 里把用户信息带回来。

### 3.5 限额与超时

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

超时只覆盖「等到上游响应头」；流式正文的长时间输出由浏览器侧
`createOpenAiLlm` 的空闲超时继续约束。

#### 瞬时故障重试

```ts
createPlingGateway({
  upstream,
  retry: { maxRetries: 2, baseDelayMs: 500, maxDelayMs: 4_000 },
});
```

默认重试 2 次，只处理 408 / 425 / 429 / 5xx、网络失败和等待响应头超时。
400 / 401 / 403 不重试；流式请求一旦开始透传就不再重放。预算用完后错误体带
`retryExhausted: true`，`@plingjs/agent` 会据此停止浏览器侧再重试，避免两层预算相乘。

浏览器侧预算用 `VITE_AGENT_MAX_RETRIES` / `VITE_AGENT_RETRY_BASE_DELAY_MS` /
`VITE_AGENT_RETRY_MAX_DELAY_MS` 配置（默认 3 / 500 / 4000）。`runtime.telemetry.summary()`
报告 `retries` 与 `retryExhausted`；失败调用事件带 `status`、`retryable`、`retryExhausted`
和截断后的 `reason`。

### 3.6 流式

网关检测 `stream: true` 或上游的 `text/event-stream`，直接把 body 透传，
不缓冲、不改写。`createOpenAiLlm(..., { onDelta })` 收到的增量与直连一致。

### 3.7 接入现有 Node 服务

```ts
import { createPlingGateway, toNodeHandler } from "@plingjs/server";

const handler = toNodeHandler(gateway);
createServer((req, res) => void handler(req, res)).listen(5192);
```

也可以只调用 `gateway.handle(new Request(...))`，接到 Bun / Deno / Serverless / 现有框架。

## 4. API 参考

```ts
interface PlingGatewayOptions {
  upstream: string | { baseUrl: string; apiKey?: string; headers?: Record<string, string> };
  model?: string;
  allowedModels?: readonly string[];
  authorize?: (ctx: { request: Request; headers: Headers; path: string }) =>
    | boolean
    | { ok: true; user?: unknown; headers?: Record<string, string> }
    | { ok: false; status?: number; message?: string };
  allowAnonymous?: boolean;
  onAudit?: (event: GatewayAuditEvent) => void | Promise<void>;
  fetch?: typeof fetch;
  timeoutMs?: number;
  retry?: false | { maxRetries?: number; baseDelayMs?: number; maxDelayMs?: number };
  maxBodyBytes?: number;
}

createPlingGateway(options): { handle(request: Request): Promise<Response> };
toNodeHandler(gateway): (req, res) => Promise<void>;
```

路由约定：路径以 `/chat/completions` 结尾即可，因此可以挂在任意前缀下；
`GET .../health` 返回 `{ ok: true, service: "pling-gateway" }`。

完整错误码见 [`packages/server/README.md`](../../../packages/server/README.md)。

## 5. 测试覆盖

```bash
pnpm --filter @plingjs/server test
pnpm --filter @plingjs/case-031-vue-node-gateway test
```

网关层：

- 服务端密钥注入、固定模型、模型白名单；
- 无鉴权配置 fail-closed、authorize 放行 / 拒绝、用户头透传；
- SSE 原样透传；
- 请求体上限、非法 JSON、方法 / 路径限制；
- 上游错误不泄漏正文与密钥、超时 504；
- 5xx 有界重试、重试耗尽标记 `retryExhausted`、Agent 不再放大预算；
- 连续两次瞬时故障（503 + 504）后第三次成功：网关审计 `attempts: 3`，Agent 侧只记一次调用；
- 审计不含 prompt / 回复正文；
- upstream URL 校验（协议 / 内嵌凭证）；
- `node:http` 适配器。

案例层：

- 未登录与跨源请求不能调用模型；登录放行，退出后旧会话立即失效；登录失败限流与 HTTPS Secure Cookie 均有覆盖；
- 浏览器配置 `apiKey` 为空；
- 现有 `createOpenAiLlm` 不改代码穿过网关，tool_call 与 SSE 都正常；
- 网关重试耗尽后，客户端 `createLlmChain` 只看到一次失败，不再追加客户端重试；
- 页面身份与跨页 agent 流程保持通过。

真模型：

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-031-vue-node-gateway test real-model
```

需要 `.env.gateway` 里有 `PLING_UPSTREAM_BASE_URL` / `PLING_UPSTREAM_API_KEY`。

## 6. 已知限制

- 网关不跑 agent 循环，也不理解页面动作；它只看到模型请求。
- 不做多租户密钥托管、配额计费、策略中心；这些属于企业自己的基础设施。
- 不自动转发浏览器 cookie；需要时由 `authorize` 明确返回上游头。
- 超时只覆盖上游响应头；流式正文靠浏览器侧空闲超时。
- 没有内置 CORS；同源部署或由反向代理处理。
- `allowAnonymous` 只适合本地演示 / 内网可信环境。
- 案例登录是单账号演示实现：会话只存内存，服务重启后失效；多实例部署需要共享会话存储。
- 默认演示账号为 `demo / 123456`，登录页公开显示账号和密码；密码可在环境变量中覆盖，长度至少 6 个字符。这里不提供找回、用户管理、角色管理或企业 SSO；生产应接入现有身份提供方。

## 7. 上线清单

- [ ] 不启用 `allowAnonymous`，把 `authorize` 接到真实身份提供方；
- [ ] 固定 `model` 或配置 `allowedModels`；
- [ ] `onAudit` 落到企业日志 / 审计系统；
- [ ] 反向代理限制请求体大小与速率；
- [ ] 网关只在内网暴露，不直接对公网开放；
- [ ] 密钥放 Secret 管理器，不进仓库 / 镜像 / 前端构建。
