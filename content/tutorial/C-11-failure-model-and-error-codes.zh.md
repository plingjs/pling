---
id: C-11
title: 失败模型与错误码
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 失败模型与错误码

“助手没做成”可能代表很多情况：模型请求根本没有发出、能力超出当前会话范围、动作暂不可用、用户拒绝了确认、handler 执行失败，或者动作已发出但页面没有出现预期状态。恢复方法取决于失败发生在哪一层。

## 先找到失败边界

| 边界 | 示例 | 优先检查 |
| --- | --- | --- |
| 配置 | `NOT_CONFIGURED`、`MODEL_BASE_URL_MISSING`、`MODEL_NAME_MISSING` | 模型地址、模型名称，以及当前传输是否需要密钥 |
| Surface 协议 | `INVALID_REQUEST`、`PROTOCOL_VERSION_UNSUPPORTED`、`CAPABILITY_NOT_EXPOSED`、`RATE_LIMITED`、`REPLAY_DETECTED` | 请求结构、协议版本、已验证会话的能力范围、页面当前暴露情况和重试窗口 |
| 动作执行 | `ACTION_NOT_FOUND`、`ACTION_UNAVAILABLE`、`PERMISSION_DENIED`、`INVALID_PARAMS`、`EXECUTION_FAILED`、`EXPECTATION_FAILED` | 当前声明、不可用原因、参数校验、handler 结果和实际页面状态 |
| 模型或网络 | `LLM_FAILED`、超时、重试耗尽 | 网关健康状态、请求 id、服务商响应类型和有界重试策略 |

不要把所有协议失败都用“扩大白名单”来处理。`CAPABILITY_NOT_EXPOSED` 表示当前页面和会话没有暴露这项能力；先确认用户、页面和作用域是否正确。`PROTOCOL_VERSION_UNSUPPORTED` 需要兼容的客户端；`RATE_LIMITED` 需要等待；`REPLAY_DETECTED` 需要为新调用生成新的 request id，不能重放旧请求。

## 协议失败和动作失败的返回结构不同

Surface 在协议边界拒绝请求时返回 `ok: false`。如果请求已到达动作执行器，`ok` 仍为 `true`，但执行结果中可能包含结构化错误：

```ts
// 当前会话没有暴露这项能力。
{ ok: false, error: { code: "CAPABILITY_NOT_EXPOSED", message: "..." } }

// 请求已到达执行器，但动作被拒绝。
{ ok: true, result: { error: { code: "PERMISSION_DENIED", message: "..." } } }
```

只检查 `ok` 的客户端可能会把被拒绝的动作报告成成功。必须同时检查协议包络和动作执行结果。

## 根据实际状态恢复

- `NOT_CONFIGURED` 或配置诊断：先补齐诊断中指出的模型配置，再发送请求。
- `CAPABILITY_NOT_EXPOSED`：重新读取当前页面描述，并检查页面白名单与已验证会话作用域。只有用户授权的任务确实需要时，才调整作用域。
- `ACTION_UNAVAILABLE`：读取原因并满足对应前置条件，不要绕过保护条件。
- `INVALID_PARAMS`：按 schema 修正指出的字段，不要原样重发参数。
- `PERMISSION_DENIED`：停止当前操作，只使用当前用户获准的路径。
- `EXPECTATION_FAILED`：动作已发出，但没有观察到预期结果。先重新读取页面，再判断是否继续；不要立刻重复写操作。
- `LLM_FAILED`：保留请求 id，检查网关和服务商状态，只按有界策略重试。

## 保留诊断证据

稳定错误码、错误说明、当前页面快照，以及请求或运行 id 共同构成恢复所需的信息。面向用户的提示可以本地化，但程序逻辑应根据稳定错误码分支，不要匹配翻译后的文本。

完整错误码、默认值和适配器差异见[错误码与诊断参考](/zh/reference/error-codes-and-diagnostics)。
