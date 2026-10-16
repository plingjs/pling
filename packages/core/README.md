# @pageelf/core

pageelf 的**框架无关内核**。这一层不允许出现任何 Vue / React 概念。

| 模块 | 职责 |
| --- | --- |
| `types.ts` | `Binding` / `StateExposure` / `Adapter` / `Primitive` / `Kind` / `Fidelity` / `Availability` |
| `registry.ts` | 动作注册表：`bind` / `expose` / `declareScope` / `snapshot`（`actions` + `unavailable` + `state` + `stateViews` + 作用域裁剪）（`createRegistry({ defaultApproval })` 决定没写 `confirm` 的动作默认问不问，默认 `danger`） |
| `state.ts` | 状态暴露的**有界序列化**：深度 / 数组 / 字段 / 字符串上限，裁掉必留说明，抗循环引用 |
| `primitives.ts` | UI 原语参数表 + 校验（`click` / `type` / `select` / `scroll` / `navigate` / `press`） |
| `policy.ts` | 权限决策：只看 `approval`（`none` / `ask` / `ask-always`），fail-closed |
| `runtime.ts` | 7 步执行流水线 + tool-calling 循环（含原地打转检测 / 错误预算保护） |
| `errors.ts` | 结构化错误码 |
| `llm.ts` | 模型接口：`Llm = (messages, tools, options?) => result`，可注入假实现；`options` 里是过程能力（`signal` 取消 / `onDelta` 流式） |

```ts
import { createRegistry, createPolicy, createRuntime, sanitizeState } from "@pageelf/core";

// 动作：能点什么
registry.bind(binding);
// 状态：现在是什么样（只读视图，进快照前会被有界序列化）
registry.expose({ key: "list", description: "列表状态", read: () => ({ shown: 1, total: 42 }) });
```

`expose` 的取舍见 `docs/STATE-01.md`：**只给视图，不倾倒 store**。

## 不可用 ≠ 不存在

`Binding.isAvailable()` 除了 `true` / `false`，还可以返回 `{ available: false, reason: "先选中至少一条订单" }`。

原因会被带到两个地方：快照里的 `unavailable`（`actions` 之外的单独一段），以及执行时的
`ACTION_UNAVAILABLE` 错误信息。这是必需的 —— 模型的世界观只有动作清单，一个按钮只是从清单里消失，
它就会得出「这个页面没有这个功能」，然后转头告诉用户「做不到」。

`unavailable` **同形状只留一条**（`remove@order:*` 是一类动作，42 行不该产生 42 条一样的原因），
完整数量看 `unavailableTotal` —— 提示层再按形状折叠，最终只占几行 token。

运行：`pnpm --filter @pageelf/core test`
