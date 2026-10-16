# @pageelf/core

pageelf 的**框架无关内核**。这一层不允许出现任何 Vue / React 概念。

| 模块 | 职责 |
| --- | --- |
| `types.ts` | `Binding` / `StateExposure` / **`RecordDeclaration`（一行业务数据）** / `Adapter` / `Primitive` / `Kind` / `Fidelity` / `Availability` |
| `registry.ts` | 动作注册表：`bind` / **`declareRecord`** / `expose` / `declareScope` / `snapshot`（`actions` + **`records`** + `unavailable` + `state` + `stateViews` + 作用域裁剪）（`createRegistry({ defaultApproval, recordLimits })` 决定没写 `confirm` 的动作默认问不问、行数据留几条） |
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

## 记录（行数据）

```ts
registry.declareRecord({ id: "SO-1001", fields: { 客户: "华远科技", 金额: 3200 } });
registry.snapshot().records;      // [{ id, fields, source: "declared" }, …]
registry.snapshot().recordsTotal; // 42（含被上限 / 区域裁掉没列的）
```

动作是**元素级**的（42 行列表 = 126 个 id），记录是**行级**的（O(字段)）——
有它模型才能「基于数据判断」，而不是照着动作清单点名。字段在**组装快照时**才读
（接受函数：适配器借此做实时读 + 解包框架的 ref），并走 `sanitizeState` 的有界序列化；
条数上限默认 30（`createRegistry({ recordLimits })`），裁掉的部分**只报数、不静默**。

它是**读**：不产生任何可执行动作，所以「未注册不兜底」不受影响。

运行：`pnpm --filter @pageelf/core test`
