# 审批（approval）

`v-tool` 的风险等级与确认策略。默认不使用后端；需要服务端验证时属于可选高保证档。

## 声明字段

```ts
interface ToolApprovalFields {
  kind?: "read" | "write" | "danger";
  confirm?: boolean | "always";
}
```

| 字段 | 默认 | 作用 |
| --- | --- | --- |
| `kind` | `"write"` | 风险等级；低于原语下限时会被抬回下限 |
| `confirm` | 省略 | 显式覆盖确认策略；优先级高于 `kind` 与全局默认 |

## 解析结果

快照里的 `approval` 只有三档：

| 值 | 行为 | 面板 |
| --- | --- | --- |
| `none` | 直接执行 | 不出现 |
| `ask` | 问一次；同形状动作可在本会话内记住 | 批准本次 / 始终允许 |
| `ask-always` | 每次都问 | 只有批准本次 / 拒绝 |

## 解析规则

| `kind` | `confirm` | 结果 |
| --- | --- | --- |
| 任意 | `false` | `none`（danger 会告警） |
| 任意 | `"always"` | `ask-always` |
| `danger` | 省略或 `true` | `ask-always` |
| `read` / `write` | `true` | `ask` |
| `read` | 省略 | `none` |
| `write` | 省略 | 看 `defaultApproval` |

`danger` 是下限：任何声明都不能让 danger 低于 `ask-always`。

## 全局默认

```ts
createPling({ agent: { config: { defaultApproval: "kind" } } });
```

也可以使用 `.env.local`：

```dotenv
VITE_AGENT_DEFAULT_APPROVAL=kind
```

| 值 | read | write | danger |
| --- | --- | --- | --- |
| `"danger"`（默认） | `none` | `none` | `ask-always` |
| `"kind"` | `none` | `ask` | `ask-always` |

## 动作形状

`ask` 的「始终允许」按动作形状生效：`remove@t1` 与 `remove@t4` 属于同类；
`reset_all` 是另一类。`ask-always` 不记录任何形状。

## 快照

```ts
const action = pi.registry.snapshot().actions.find((item) => item.id === "remove@t1");
action?.approval; // "ask-always"
```

`approval` 是声明期解析结果，可用于开发期图例、覆盖率检查与审计视图；不在运行时重新计算。

## fail-closed

- `kind` 省略 → 按 `write` 处理；
- 原语有风险下限，声明不能更松；
- 需要确认但没有确认通道或超时 → 拒绝；
- 未注册动作不可调用。

## 与 handoff / surface 的关系

- `handoff`：用户亲手做（验证码 / 本人复核），不是「批准 agent 做」；
- `@plingjs/surface`：外部 Agent 的能力边界；不能替代确认，也不能替代后端授权；
- L3 challenge / receipt：可选的服务端验证档，见 `cases/044-vue-order-approval-issued`。

## 相关

- 指南：[审批与信任分层](/guide/trust)
- 案例：`cases/045-vue-trust-tiers`
- 设计：`docs/TRUST-01.md`
