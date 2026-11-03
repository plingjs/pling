# 存在感（presence）

执行动作时高亮目标元素。**默认开启，无需业务声明。**

## `createPling({ presence })`

```ts
createPling();                                      // 默认：ring，700ms
createPling({ presence: false });                   // 关闭
createPling({ presence: { effect: "spotlight" } }); // 聚光
```

| 取值 | 含义 |
| --- | --- |
| 省略 | 默认开启，`ring` |
| `false` | 完全关闭（不创建任何 DOM） |
| `true` | 同省略 |
| `PresenceOptions` | 细调 |

## `PresenceOptions`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `effect` | `"ring" \| "spotlight" \| "none"` | `"ring"` | 画法；`"none"` 等价关闭 |
| `minVisibleMs` | `number` | `700` | 非接力动作至少显示多久（ms） |
| `waiting` | `boolean` | `true` | `handoff` 期间是否高亮 |
| `render` | `(el: Element, state: PresenceState) => HTMLElement \| null` | — | 自定义内容；返回 `null` 用默认画法 |

## `PresenceState`

```ts
type PresenceState = "acting" | "waiting" | "idle";
```

| 状态 | 时机 |
| --- | --- |
| `acting` | 开始执行一个动作 |
| `waiting` | 进入人工接力，等用户完成 |
| `idle` | 动作结束 / 接力结束 |

## `Binding.presence`（适配器作者）

```ts
interface Binding {
  presence?(state: PresenceState): void;
}
```

`@plingjs/core` 的执行器在以下时机调用：

```text
可用性检查通过
  ├─ 普通动作：acting → run() → idle（run 抛错也会 idle）
  └─ handoff ：waiting → 等用户 → idle
```

约束：

- **只通知，不渲染**：core 不认识 DOM、样式、动画；
- `idle` 必须在 `finally` 里发，否则高亮会永远留在页面上；
- 动作不可用 / 找不到时**不通知**——高亮一个没被碰的元素是误导。

React / 原生适配器实现同一个回调即可复用整套语义。

## DOM 契约（默认实现）

| 属性 | 值 |
| --- | --- |
| `data-pling-presence` | overlay 标记 |
| `data-pling-ui` | 框架界面（派生 / 覆盖率 / 遮挡判定跳过） |
| `data-effect` | `ring` / `spotlight` |
| `aria-hidden` | `true` |

样式只注入一次（`#pling-presence-style`），多个应用实例共用。

层级约定：`PLING_PRESENCE_Z_INDEX`（高亮）低于 `PLING_UI_Z_INDEX`（`<AgentDock>` 等
Pling UI）。这样高亮可以盖住业务页面，但不会穿透已经打开的聊天面板。

## 相关

- 指南：[存在感](/guide/presence)
- 案例：`cases/035-vue-presence`
