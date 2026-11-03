# 薄 Node 网关

同一套订单页面，模型请求不再从浏览器直连第三方，而是走一个独立的 Node 进程：

```text
浏览器（Vue + Pling + AgentDock）
  │  登录后带 HttpOnly 会话 Cookie；POST /api/llm/v1/chat/completions
  ▼
Vite dev proxy（生产换成你们的反向代理）
  ▼
@plingjs/server 网关 :5192                    ← 密钥 / 鉴权 / 审计
  ▼
OpenAI 兼容模型服务
```

本案例验证：业务页面和 `<AgentDock />` 不变；模型请求经过登录鉴权的服务端网关，密钥永远不进浏览器。

## 跑起来

```bash
cd cases/031-vue-node-gateway
cp .env.gateway.example .env.gateway   # 按需填写上游密钥；演示账号默认是 demo / 123456
pnpm dev
```

打开 `http://localhost:5191/demo/`，登录页会显示当前配置的演示账号。默认是用户名 `demo`、密码 `123456`；需要修改时，在 `.env.gateway` 中设置 `PLING_DEMO_USERNAME` 和 `PLING_DEMO_PASSWORD`（密码至少 6 个字符），再点右下角助手：

- 「打开 SO-1002 的详情，把状态改为已发货，再返回列表」
- 「查看 SO-1003 的详情」

`pnpm dev` 会同时起两个进程：

| 端口 | 进程 | 作用 |
| --- | --- | --- |
| 5191 | Vite | 页面；把 `/api/auth` 与 `/api/llm` 代理到 5192 |
| 5192 | `server.mjs` | 登录会话与 `@plingjs/server` 网关；持有密钥、写审计 |

网关终端会逐条打印 `{"type":"pling.audit",...}`：请求 id、模型、耗时、字节数、状态。
**没有任何 prompt / 回复正文**。

没有模型密钥时，可在 `.env.local` 里设置 `VITE_AGENT_SCRIPTED=1` 使用脚本模型离线看页面；
仍需先登录才能打开助手，这条模型路径不经过网关。

## 业务侧新增了什么

1. `demo/agent-config.ts`：`baseUrl: "/api/llm/v1"`、`apiKey: ""`；
2. `src/demo-auth.mjs`：单账号登录、失败限流、短期随机会话、HttpOnly Cookie 与来源校验；
3. `server.mjs`：将登录校验接入 `@plingjs/server` 的 `authorize`，通过 `node:http` 同时提供登录与模型路由；
4. `vite.config.ts`：把 `/api/auth` 与 `/api/llm` 代理到 5192。

页面组件、`v-tool`、页面身份、agent 循环都没有为网关改动。

## 测试覆盖

```bash
pnpm --filter @plingjs/server test
pnpm --filter @plingjs/case-031-vue-node-gateway test
```

- 网关：服务端密钥注入、固定模型、模型白名单、鉴权钩子、fail-closed、审计、流式透传、
  请求体上限、非法 JSON、上游错误 / 超时、上游 URL 校验、`node:http` 适配；
- 案例：未登录与跨源请求均不能调用模型；正确登录后网关放行，退出登录后会话立即失效；
  Cookie 标记为 HttpOnly / SameSite=Lax；浏览器配置里 `apiKey` 为空；现有 `createOpenAiLlm`
  不改代码即可穿过网关（含 tool_call 与 SSE）；
- 真模型 opt-in：`PLING_REAL_MODEL=1` + `.env.gateway`，走完整网关链路执行跨页任务。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。

## 鉴权边界

这是一个方便本地验证的单账号示例：会话保存在 Node 进程内存，服务重启后全部失效；默认账号为 `demo / 123456`，也可在 `.env.gateway` 中覆盖。登录页会公开显示当前用户名和密码，因此这只是演示门禁，不能保护公开部署。生产环境请将 `authorize` 接到现有身份提供方，并使用共享会话存储、HTTPS、反向代理限流与 Secret 管理器。不要把这里的演示账号系统当成多用户身份平台。
