---
id: C-08
title: 接入外部 Agent
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 接入外部 Agent

外部 Agent 应调用页面声明的业务能力，不必重新学习一套页面选择器。Pling 让业务页面继续掌握执行权：页面声明有限的能力，网关验证并转发外部请求，页面再交给已有执行器处理。

当前参考架构中，网关把 MCP 客户端连接到用户已经打开的业务页面：

```text
已登录用户 → 业务后端 → 页面会话 → 已打开的浏览器页面
                                  ↑ WebSocket
Agent 运行时 → MCP over HTTPS → Surface 网关
```

网关负责传输和会话边界。它不运行 Agent 模型、不替 Agent 决定业务操作，也不替代应用自身的授权检查。

## 连接过程

`@plingjs/surface-gateway` 参考实现按以下顺序工作：

1. 应用后端验证当前用户，并创建一个能力范围明确、带有效期的页面会话。
2. 页面拿到页面会话后，通过 WebSocket 连接网关。
3. 页面向网关申请一次性配对码并展示给用户；用户再把配对码交给自己的 Agent 客户端。
4. Agent 领取配对码，获得作用域受限的 Agent token 和 MCP 地址。
5. Agent 调用 `pling_surface_describe` 读取当前页面能力与有限上下文，再调用 `pling_surface_invoke` 请求执行一项已声明能力。
6. 网关把 Surface 报文转发给页面。页面校验请求后调用已有执行器。如果需要人工确认，用户在业务页面完成确认；Agent 可以查询待处理调用的状态，但不能批准自己的请求。

当前参考实现中，页面会话和 Agent 会话默认有效 24 小时，配对码默认有效 2 分钟；租户配置可以缩短会话有效期。这些是实现默认值，不是生产建议。应根据任务需要和威胁模型设置有效期。配置契约见网关 README。

## 各部分负责什么

| 部分 | 负责 | 不负责 |
| --- | --- | --- |
| 业务页面 | 声明选定能力，并运行已有执行器 | Agent 身份或最终业务授权 |
| Surface 运行时 | 投影页面契约，并检查本次有效能力范围 | 用户登录、网络传输或第二套业务实现 |
| 网关 | 验证或配对客户端，并转发消息 | 模型推理或具体记录权限 |
| 应用后端 | 验证用户，并授权每项业务操作 | 外部 Agent 的任务规划 |
| Agent 宿主 | 用自己的模型理解请求并选择已声明能力 | 超出页面会话或后端授权范围的权限 |

暴露某项能力，只表示页面提供了一条可调用路径。业务后端仍须对每次具体记录操作重新授权。Agent token 有效，不代表它可以访问超出用户应用会话权限的数据或操作。

## 沿用页面已有操作

页面内助手和外部 Agent 可以使用同一份动作声明和业务 handler。Surface 只增加外部协议边界，不应重写 handler 或建立另一套权限系统。在参考网关架构中，应用后端先验证登录用户并创建页面会话；页面连接网关；用户授权连接后，外部 Agent 再取得另一份范围受限的会话。

页面的暴露清单是这条连接可用能力的上限，Agent 会话可以进一步缩小范围。写操作和破坏性操作尤其要使用明确白名单。绝不能根据外部 Agent 自报的 `userId` 拼装已验证会话。包级接入步骤见[向外部 Agent 暴露能力](/zh/operations/expose-capabilities-to-external-agents)或[构建外部 Agent 客户端](/zh/surface/build-an-external-agent-client)。

`describe` 描述的是当前可用能力，不保证之后的调用一定成功：页面状态可能改变，目标记录可能消失，用户可能拒绝确认，后端也可能拒绝交易。收到 `invoke` 时，执行器和业务后端仍要检查最新状态。

## MCP 是一种绑定方式，不是页面契约

Surface 内核提供 `describe` 和 `invoke` 两种方法。参考网关将它们映射为 MCP 工具 `pling_surface_describe` 和 `pling_surface_invoke`；对于等待人工批准的调用，还提供状态查询工具。其他传输也可以承载相同的 Surface 报文，但仍须自行设计身份验证、过期、撤销、限流、防重放和审计。

不要在请求体里接受未经验证的 `userId`，不要把模型服务商密钥交给页面，也不要添加通用 `click(selector)` 或 `eval` 工具。网关一旦开始转发任意浏览器命令，就已经越过能力边界。

## 参考网关没有替你解决什么

`@plingjs/surface-gateway` 是 Node 参考实现，不是托管的多租户服务。默认会话存储在内存中。生产部署需要把持久化存储、租户级身份和管理凭证、共享限流、审计保留、审批记录接入应用自己的后端；同时配置 TLS，并限制允许连接的页面来源。

如果 Agent 能直接使用 CDP 控制浏览器，网关无法阻止它绕开 Surface。网关的价值在于：对于遵循契约的客户端，提供一条范围更小、含义更清楚、可追溯的调用路径。

## 通过完整案例继续

- 打开[外部 Agent 案例](/zh/examples/external-agent-surface)，查看页面、网关和 MCP 客户端如何协作。
- 阅读 [`@plingjs/surface-gateway` README](https://github.com/plingjs/pling/tree/main/packages/surface-gateway)，查看配置方法和当前限制。
- 通过 [Surface 基础：describe 与 invoke](/zh/surface/surface-basics-describe-and-invoke)了解协议调用。
- 通过[向外部 Agent 暴露能力](/zh/operations/expose-capabilities-to-external-agents)了解应用侧接入步骤。
