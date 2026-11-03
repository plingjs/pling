# 敏感数据（sensitive）

让模型知道字段存在、不知道具体值。`v-record` 与 `useAgentState` 共用同一条出站管线。

## `sensitive(value, mode?)`

```ts
import { sensitive } from "@plingjs/vue";
```

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `value` | `unknown` | — | 原始值（只在内存里，出站前换掉） |
| `mode` | `SensitivityMode \| SensitiveOptions` | `"hidden"` | 脱敏方式 |

```ts
type SensitivityMode = "hidden" | "masked" | "token" | "hint";

interface SensitiveOptions {
  mode?: SensitivityMode;
  /** masked 的自定义遮罩（拿到原值） */
  mask?: (value: unknown) => string;
  /** hint 模式给模型看的类型说明 */
  hint?: string;
}
```

| 模式 | 模型看到 | 用户看到 |
| --- | --- | --- |
| `hidden` | `[hidden]` | `[hidden]` |
| `masked` | `110***********1042`（长度 ≥ 8 保留前 3 后 4） | 同样的掩码（有损，无法还原） |
| `token` | `&#123;&#123;p:1a2b3c4&#125;&#125;` | 真值（聊天里由渲染层还原） |
| `hint` | `[中国手机号]`（默认 `[hidden]`） | 同模型 |

空值（`null` / `undefined`）渲染为 `null`；数组逐项遮罩；对象整体渲染为 `[hidden]`。

## 代号（token）

格式：`&#123;&#123;p:<7 位 base36>&#125;&#125;`，由 `hash(会话随机盐 + 规范化值)` 得到。

| 行为 | 说明 |
| --- | --- |
| 稳定性 | 同一会话内同一值 → 同一代号 |
| 生命周期 | 页面实例销毁即失效；刷新换一批 |
| 解析时机 | 参数校验之前（正则 / 枚举看到真值） |
| 未知代号 | `INVALID_ARGS`，不执行 |

## `registry.tokens`

| 成员 | 说明 |
| --- | --- |
| `tokenOf(value)` | 取稳定代号（幂等） |
| `resolve(text)` | 已知代号 → 真值 |
| `redact(text)` | 真值 → 代号（出站反向脱敏） |
| `unknownTokens(value)` | 文本里引用了但不存在的代号 |
| `size` | 已登记值数量 |

## 出站管线

```text
v-record.fields / useAgentState
  → sanitizeState(value, limits, { vault })   // 先脱敏，再裁剪
  → snapshot → 提示词

用户输入
  → registry.redactText(input)                // 已知值先换代号
  → history → 提示词

工具回执
  → registry.redactText(JSON.stringify(outcome))
  → truncateToolResult → history → 提示词
```

执行错误信息与页面反馈同样过 `redactText`。

## 用户侧展示

模型只见过代号，但用户在自己浏览器里应该看到真值 —— 安全边界是「真值不出浏览器」。
框架默认在**渲染层**还原：历史、localStorage、发给模型的请求里仍然是代号。

```ts
createPling();                            // 默认：聊天与「最近操作」里还原成真值
createPling({ revealSensitive: false });  // 连屏幕也不留痕（录屏 / 共享屏幕）
```

| 位置 | 用户看到 |
| --- | --- |
| 聊天（助手 / 最终回复 / 错误 / 提示） | 真值 |
| 「最近操作」的参数与结果 | 真值 |
| 「模型看到的行数据」（案例控制台） | 代号（那是教学视图，故意保留） |

自定义聊天 UI 时，给 `<AgentChat :reveal="...">` 传一个展示层改写函数；不传就原样显示代号。

用户自己输入里出现的**已知**敏感值，在进模型前同样会换成代号（执行动作时再还原）；
聊天里显示给用户的仍是他自己打的原话。

框架的系统提示也会要求模型把代号当成普通值直接引用，不要在回答里补一句
「已脱敏 / 看不到」—— 否则会和用户看到的真值自相矛盾。

## 适配器作者

`sanitizeState` 的第三个参数是可选的 `{ vault }`：

```ts
sanitizeState(value, limits, { vault: registry.tokens })
```

没有 vault 时 `token` 模式退化为 `hidden`（fail-closed）。

## 相关

- 指南：[敏感数据](/guide/sensitive)
- 案例：`cases/036-vue-order-sensitive`
- 设计：`docs/PERCEPTION-01.md` §32
