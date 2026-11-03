# Pling 错误码与错误文案策略

> 状态：基线（2026-10-23）；错误展示映射已由 `@plingjs/ui` 落地
> 目标：机器读 code，人读 message；错误码跨语言、跨版本稳定；文案可国际化。

## 0. 一句话

**错误码是协议，文案是表现。**

`ACTION_NOT_FOUND`、`PERMISSION_DENIED`、`RATE_LIMITED` 这类 code 永远不翻译，
程序、日志、审计和第三方 Agent 只依赖 code；用户界面按 locale 把 code 映射成文案。

## 1. 错误对象

现有 `code + message` 保持兼容；会话级 `error` 事件已增加可选 `messageKey` / `params`：

```ts
{
  code: "ACTION_NOT_FOUND",
  messageKey: "error.action_not_found",
  message: "Action not found.",
  params: { actionId: "approve@order:SO-1001" },
  retryable: false,
  requestId: "req_01"
}
```

规则：

- `code`：稳定、英文、机器可读，永不随 locale 改变。
- `messageKey`：i18n key；缺省时由 code 推导。
- `message`：英文默认文案；未配置 locale 时的 fallback。
- `params`：只放非敏感的结构化参数；不得放 token、Cookie、完整手机号 / 证件号。
- `retryable`：是否可安全重试；与 code 分离，因为同类错误在不同资源上可能不同。
- `requestId`：链路追踪 id，可进入日志和 UI，不进入业务上下文。

## 2. 命名

### 2.1 格式

- 统一使用 `SCREAMING_SNAKE_CASE`。
- 现有公开 code 不改名；新增 code 按领域加前缀。
- 动作 / 执行层：`ACTION_*`、`INVALID_*`、`EXECUTION_*`、`EXPECTATION_*`、`HANDOFF_*`、`STEP_*`、`LOOP_*`。
- 协议层：沿用 `pling.surface` 的公开错误码，如 `PROTOCOL_VERSION_UNSUPPORTED`、`SESSION_EXPIRED`、`RATE_LIMITED`。
- 集成包：`DELEGATION_*`、`CONTINUITY_*`、`GATEWAY_*`。
- 模型 / 网关：`LLM_*`、`UPSTREAM_*`。

### 2.2 兼容性

- code 是公开 API，破坏性改名必须进入 major 版本。
- 新增 code 是 minor 变更；调用方必须能处理未知 code。
- 不把中文、HTTP 状态、供应商名称写进 code。
- 不把同一个语义拆成多个 code；也不把不同语义合并成一个 code。

## 3. 文案与 i18n

- 框架默认英文文案。
- UI 通过 `messageKey` + `locale` 渲染；没有翻译时回退英文 `message`。
- 模型上下文使用 `promptLocale`（独立于 UI locale），错误提示可以是英文或目标语言，但必须保留 code。
- 第三方 Agent 只应依赖 code；`message` 是提示，不是协议。
- 审计只记录 code 与结构化元数据，不记录本地化 message。

message key 约定：

```text
error.action_not_found
error.permission_denied
error.rate_limited
error.session_expired
```

## 4. HTTP 映射（薄 Node 网关）

| 类别 | 典型 HTTP |
| --- | --- |
| 请求格式 / 参数错误 | 400 |
| 未认证 / 会话缺失 | 401 |
| 权限不足 / 能力未暴露 | 403 |
| 找不到动作 / 资源 | 404 |
| 重放 / 版本冲突 / 租约冲突 | 409 |
| 限流 | 429 |
| 业务期望失败 / 执行失败 | 422 |
| 内部实现错误 | 500 |
| 上游模型不可用 / 超时 | 502 / 503 / 504 |

HTTP 状态只是传输层映射；Agent 和审计仍以 `code` 为准。

## 5. 安全规则

- 不把完整 token、Cookie、Authorization、密钥写进 code / message / params。
- 不把完整手机号、证件号、银行卡号、地址写进错误文案；只给字段名和脱敏值。
- 参数校验失败只报字段与规则，不回显整个请求体。
- 上游错误只透出归一化 code 和可行动提示，不泄漏供应商标识、内部 URL、堆栈。
- 审计和日志不用本地化 message 做检索键。

## 6. 迁移顺序

1. E1 建立 `@plingjs/ui` message catalog 与 `messageKey`。
2. 先把用户可见错误从硬编码中文迁到英文 fallback。
3. 再补 `zh-CN` 与 Tier 2 文案。
4. 每次新增错误必须同时补：code、messageKey、英文 message、测试。
5. 现有 code 不重命名；只补文档和文案。

## 7. 当前实现（E1）

- `@plingjs/ui` 的 `ACTION_ERROR_MESSAGE_KEYS` 覆盖全部 `ActionErrorCode`，`RUNTIME_ERROR_MESSAGE_KEYS`
  覆盖 `NOT_CONFIGURED` / `LLM_FAILED` / `SEND_FAILED`；未知 code 统一显示本地化的
  `Unknown error`，但 code 原样保留。
- `describePlingError()` 负责“本地化摘要 + 原始 code + 可选技术 detail”；错误码不改写、不翻译。
- 配置就绪状态 `ConfigReadiness` 增加 `code` / `params`；`describePlingDiagnostic()` 让界面
  在英文模式下不显示硬编码中文 `hint`。
- 映射完整性由 `@plingjs/ui` 的 message-key 测试和 `@plingjs/agent` 的类型级
  `ActionErrorCode` 对照测试共同守护。

