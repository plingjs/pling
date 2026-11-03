# 审批与信任分层

> 一句话：大多数项目只需要前端三档确认，不需要再建一个审批后端。

pi 是前端框架。它负责「模型能不能做、用户是否批准」，但不接管业务后端的认证、事务和审计。
把这两件事分开，接入才不会变成一套新的安全基础设施工程。

## 四层，不是一层

| 层级 | 机制 | 适用场景 | 谁负责 |
| --- | --- | --- | --- |
| L0 直接执行 | `confirm: false` → `approval: "none"` | 搜索、筛选、勾选、可逆编辑 | 前端 |
| L1 首次确认 | `confirm: true` → `approval: "ask"` | 批量修改、保存编辑 | 前端 |
| L2 每次确认 | `kind: "danger"` → `approval: "ask-always"` | 删除、清空、重置 | 前端 |
| L3 后端验证 | challenge / receipt | 外部 Agent、不可逆高价值操作 | 业务后端 |

L3 是可选的高保证档，不是默认接入路径。只有需要服务端证明「谁批准了什么」时才升级。

## 最小用法

不必新增依赖。用现有 `v-tool` 字段即可：

```vue
<!-- L0：低风险、可逆 -->
<input v-tool="{ id: 'search_query', action: 'fill', confirm: false, desc: '搜索待办' }" />

<!-- L1：普通写操作，问一次；用户可记住同形状动作 -->
<button v-tool="{ id: 'toggle_all', confirm: true, desc: '把所有待办标记为完成' }">全部完成</button>

<!-- L2：破坏性操作，每次都问，没有「始终允许」 -->
<button v-tool="{ id: 'reset_all', kind: 'danger', desc: '重置全部数据（不可逆）' }">重置</button>
```

希望默认更保守时，在应用入口设一次：

```ts
createPling({ agent: { config: { defaultApproval: "kind" } } });
```

| `defaultApproval` | read | write | danger |
| --- | --- | --- | --- |
| `"danger"`（默认） | 不问 | 不问 | 每次都问 |
| `"kind"` | 不问 | 问一次 | 每次都问 |

单个动作的 `confirm` 永远优先。`danger` 是下限：即使回复「始终允许」，执行层也只放行本次。

## 什么时候升级到 L3

同时满足多项时再考虑：

- Agent 来自第三方或企业外部客户端；
- 操作不可逆或高价值（审批、支付、删除、导出敏感数据）；
- 需要服务端可验证的批准记录、审计、限流或撤销；
- 存在多用户、多 Agent 或跨会话重放风险。

只有「页面里有个删除按钮」不构成 L3 的理由——标 `danger` 就够了。
业务动作本身需要的登录鉴权、事务与幂等，应该在已有业务 API 里完成，而不是由前端确认面板补。

## 边界

- 前端确认**不是**后端授权，不能防 XSS 或脚本伪造。
- `ask` 的「始终允许」只存在当前浏览器会话，刷新即失效。
- `danger` 永远不会被长期记住。
- L3 的 token / challenge / receipt 不能进入 Agent 上下文、聊天、状态或页面展示。
- 需要连接外部 Agent 时，先读[外部 Agent 接入](/guide/external-agents)。

## 案例

- `cases/045-vue-trust-tiers`：零后端 Todo，三档在同一页可操作、可断言。
- `cases/044-vue-order-approval-issued`：后端签发 challenge、一次性 receipt 的高保证参考。

详细参数见[参考：审批](/reference/approval)。
