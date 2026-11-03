# Pling 模型访问与在线 Demo 策略

> 状态：决策基线（2026-10-23）
> 范围：框架配置、公开 Demo、生产网关、企业 BYOK、外部 Agent。
> 结论先行：**公开 Demo 不在聊天窗口收集 `baseUrl` / `model` / `apiKey`。**

## 0. 一句话方案

浏览器永远只认识一个**同源模型入口**；真实上游地址与密钥留在服务端。

```text
Pling（浏览器）
  │  POST /api/llm/v1/chat/completions    无 baseUrl 之外的上游信息、无密钥
  ▼
Demo / 业务网关（同源）
  │  会话、限流、预算、模型固定、审计
  ▼
@plingjs/server  ──►  OpenAI 兼容模型服务
```

公开 Demo 使用的是“服务端提供的一次演示额度”，不是“让访客自带钥匙”。

## 1. 五种访问模式

| 模式 | 浏览器持有模型 key | 谁配置 | 用途 | 默认入口 |
| --- | --- | --- | --- | --- |
| `direct` | 是 | 开发者 | 本地开发、内网试验 | 否 |
| `gateway` | 否 | 业务后端 | 生产应用 | 是（生产） |
| `demo` | 否 | Pling 运营方 | 官网公开演示 | 是（公开 Demo） |
| `byok` | 否 | 企业管理员 | 企业在自己的控制面接入自己的密钥 | 否 |
| `external-agent` | 否 | 用户自己的 Agent | 用户用自己的模型操作站点 | 否（高级入口） |

### `direct`：只允许开发 / 测试

`.env.local` 或显式配置里填 `VITE_AGENT_BASE_URL` / `VITE_AGENT_MODEL` /
`VITE_AGENT_API_KEY`，浏览器直连模型。

适用于本机、内网、离线演示和兼容性排查。它**不能成为生产默认路径**：
浏览器产物、DevTools、扩展、XSS、截图和日志都可能拿走 key。

### `gateway`：生产默认路径

浏览器只配置相对路径：

```ts
createPling({
  agent: {
    config: {
      baseUrl: "/api/llm/v1",
      model: "app-chat",
      apiKey: "",
    },
  },
});
```

网关用当前用户的 Cookie / JWT / session 鉴权，再以服务端密钥访问上游。
推荐直接使用 `@plingjs/server` 的 `createPlingGateway()`；它已经提供：

- 服务端密钥、固定上游、模型白名单；
- 鉴权 hook 与 fail-closed；
- 请求体上限、超时、瞬时故障的有界重试；
- SSE 透传与不含 prompt 正文的审计元数据。

生产网关还应在外层补上登录态、租户配额、速率限制与成本预算。

### `demo`：公开 Demo 专用

公开 Demo 是 `gateway` 的一个受约束部署，不是一个让用户填 key 的特殊模式：

- 模型由服务端固定，客户端不能指定任意模型；
- 上游地址只在部署配置里出现；
- 访客通过短期匿名会话获得很小的额度；
- 额度耗尽后降级到脚本模型，或明确提示稍后再试；
- 不把模型故障、额度耗尽伪装成“模型说不能做”。

### `byok`：企业自带模型

企业管理员在自己的控制面 / Secret Manager 里保存密钥，页面只使用一个**模型别名**，
例如 `support-fast`。别名由服务端解析成真实 provider、区域、模型与密钥。

浏览器的请求里没有 provider key，也不允许用户输入任意上游 URL。
这既能控制成本、区域与数据合规，也能在后台轮换密钥而不改业务代码。

### `external-agent`：用户自己的模型

如果用户想用自己的 Codex、Claude 或其他 Agent，正确路径是 **Pling Surface**：
企业暴露经过授权、带作用域的动作；用户用自己的模型与 token 预算来操作。

不要把“用户自己的模型”降级成“在企业网页里粘贴 provider key”。
前者是协议与授权问题，后者是把站点变成凭据收集器。

## 2. 为什么聊天窗口不收集模型配置

### 2.1 安全

- key 一旦进入浏览器，就可能进入 `localStorage`、网络、日志、截图、错误上报、DevTools
  和第三方脚本；没有任何前端加密能解决“页面自己看得到 key”的问题。
- 允许用户填任意 `baseUrl`，会把页面变成数据外送通道；若服务端代填地址，又会变成
  SSRF / 开放代理。
- 公开站点收集 provider key，会显著扩大攻击面与合规责任，却不增加产品核心价值。

### 2.2 成本与滥用

- 谁持有 key，谁承担账单。公开 Demo 若允许任意 key 与模型，无法做预算与降级。
- 无限制的会话、长上下文、重试和 `maxTurns` 会形成可被批量利用的成本入口。
- 固定模型、固定预算、会话级限额，才能让 Demo 可预测地长期运行。

### 2.3 体验

- 第一次打开官网就要“注册模型 / 找 key / 填 endpoint”，是极高的转化门槛。
- 大多数访客只想知道“这个页面 Agent 能不能完成我的任务”，不是来配置模型。
- 真正想控制模型的用户，更适合使用自己的 Agent（Surface），而不是在第三方页面里托管 key。

### 2.4 兼容与支持

- 不同 provider 的 OpenAI 兼容程度不同；任意 endpoint 会把兼容性问题转嫁给框架。
- 任意模型意味着不同的工具调用、流式、错误结构和上下文窗口，演示效果不可控。
- 我们无法为“用户填错的 key / 地址 / 模型名”提供可靠支持。

## 3. 公开 Demo 的安全边界

公开 Demo 可以使用 `@plingjs/server` 作为内核，但外层必须加一层“演示运营策略”。
建议至少满足：

| 约束 | 要求 |
| --- | --- |
| 密钥 | 只放环境变量 / Secret Manager；不进入代码、镜像、前端构建与日志 |
| 上游 | 部署时固定；客户端不能更改 |
| 模型 | 服务端强制固定，最多开放别名白名单 |
| 身份 | 短期签名匿名会话；不要求登录，但必须有可限流的主体 |
| 频率 | 按 IP + 会话 + 全局三层限流 |
| 预算 | 会话调用次数、请求体大小、输出 token、上游费用都要有上限 |
| 超时 | 网关等待响应头有上限；流式有客户端空闲上限 |
| 重试 | 只做有界重试；已开始输出后不重放 |
| 审计 | 只记元数据，不记 prompt / 回复正文 / 密钥 |
| 网络 | 强制 HTTPS；Cookie 用 `HttpOnly`、`Secure`、`SameSite` |
| 止损 | 一个配置开关即可关闭真模型，切回脚本演示 |

公开 Demo 不需要 `allowAnonymous: true` 直接裸奔。更稳妥的做法是：边缘入口先签发
短期签名会话，再把请求交给 `createPlingGateway()`；网关的 `authorize` 校验该会话。
`allowAnonymous` 只用于本地 / 内网明确场景。

## 4. 失败与降级：要说真话

| 情况 | 用户体验 |
| --- | --- |
| 没有配置上游 key | 进入 **Scripted demo**，顶部持续显示“非实时模型” |
| 上游超时 / 5xx | 有界重试，仍失败则提示服务暂不可用，并提供切回脚本演示 |
| 会话额度耗尽 | 明确显示额度用尽与恢复时间，不诱导用户填 key |
| 全站预算触发 kill switch | 全站切脚本模式，保留页面与聊天历史 |
| 鉴权失败（生产） | 要求重新登录；不把登录问题伪装成模型问题 |
| 模型不支持工具调用 | 明确提示能力不匹配，不假装操作成功 |

两条硬规则：

1. **绝不静默用脚本模型冒充真模型。** 状态必须可见、可审计。
2. **绝不把密钥输入框作为故障恢复方案。**

## 5. 推荐配置形态

### 本地开发

```bash
# .env.local，仅本机，不提交
VITE_AGENT_BASE_URL=https://provider.example.com/v1
VITE_AGENT_MODEL=provider-chat
VITE_AGENT_API_KEY=sk-local-only
```

### 生产 / 公开 Demo 浏览器

```ts
createPling({
  agent: {
    config: {
      baseUrl: "/api/llm/v1",
      model: "pling-demo",
      apiKey: "",
    },
  },
});
```

### 生产 / 公开 Demo 服务端

```ts
const gateway = createPlingGateway({
  upstream: {
    baseUrl: process.env.PLING_UPSTREAM_BASE_URL!,
    apiKey: process.env.PLING_UPSTREAM_API_KEY!,
  },
  model: process.env.PLING_DEMO_MODEL!,
  authorize: verifyDemoOrUserSession,
  onAudit: writeAuditMetadata,
  timeoutMs: 30_000,
  maxBodyBytes: 512 * 1024,
  retry: { maxRetries: 1 },
});
```

这里只展示当前 `@plingjs/server` 已有的能力；限流、预算、签会话、kill switch
属于 Demo 部署外壳，不应塞进 `@plingjs/server` 的核心协议。

## 6. 框架要不要新增配置项

**公开 Demo 仍然不需要，也不允许“聊天窗口模型设置”。**

现有 `AgentConfig` 已能表达三种主路径：

- 绝对地址 + key：`direct`，只用于开发；
- 相对地址 + 空 key：`gateway` / `demo`；
- 注入自定义 `Llm`：由应用自己决定模型来源（脚本模型、企业网关等）。

框架提供一个**显式 opt-in** 的 `modelSettings`，用于确实需要访问者自带模型的本地工具、
可信内网和产品演示。它不是公开 Demo 的替代路径，默认值必须是 `off`：

| 模式 | 含义 | 默认 |
| --- | --- | --- |
| `off` | 不显示任何模型设置入口 | 是 |
| `readonly` | 只展示应用托管的地址与模型，不显示密钥 | 否 |
| `byok` | 允许填写 OpenAI 兼容地址、模型与密钥 | 否 |

`byok` 密钥默认只在内存；显式 `persist: "session"` 才进入 `sessionStorage`，
永远不进入 `localStorage`。保存后必须取消旧运行时、清空对话并重建新运行时，
不能在飞行中的请求上替换模型。应用注入了自己的 `llm` 时，`byok` 入口必须隐藏。

公开 Demo、生产 SaaS 和企业 BYOK 仍遵守前文的网关 / 别名规则：
不收集 provider key，不允许客户端改变上游，不把浏览器密钥输入框作为故障恢复方案。

## 7. 实施顺序

1. **策略定稿**：本文作为公开 Demo 与生产接线的基线。
2. **Demo Gateway**：在公开仓库 `examples/demo-gateway` 提供薄示例，复用
   `createPlingGateway()`，加会话、限流、预算、kill switch。
3. **Demo UI**：真模型不可用时显示状态并切换脚本模型；不出现模型配置表单。
4. **发布守卫**：公开 Demo 构建检查 `VITE_AGENT_API_KEY` 不存在，扫描 `dist/` 中
   常见 key 形态；CI 不注入真实 key。
5. **文档**：在英文 Quick Start / Node Gateway 中分别讲清“本地直连”和“线上网关”。

## 8. 验收清单

- [ ] 公开 Demo 的网络请求里没有 provider key。
- [ ] 前端源码、构建产物、localStorage、URL 与日志里没有 provider key。
- [ ] 客户端无法改变上游地址；模型只能使用服务端白名单。
- [ ] 无 key 时进入脚本模式，并且界面明确标注。
- [ ] 额度耗尽 / kill switch 时仍可浏览页面与查看历史，不要求用户填写 key。
- [ ] 会话、IP、全局三层限额都返回稳定错误码与可本地化文案。
- [ ] 审计只包含元数据，不包含 prompt、回复正文与密钥。
- [ ] 使用自己的模型时，文档把用户引导到 Surface / 外部 Agent，而不是浏览器 key 输入。

## 9. 非目标

- 不在框架核心内实现多租户计费或密钥托管。
- 不把公开 Demo 做成通用模型代理。
- 不允许任意 `baseUrl` 透传。
- 不保存访客的 provider 凭据。
- 不用“用户自带 key”作为公开 Demo 的主要转化路径。
