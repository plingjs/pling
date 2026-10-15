# 001 · 最小闭环（core + Vue 适配器）教程

> 本教程针对 `cases/001-m1-core-vue` 这一个版本，只描述该版本真实存在的东西。
> 想看这个案例在整个项目里的位置，先读仓库根目录的 `docs/INDEX.md`。

## 介绍

这是 pageelf 的第一个可运行切片。它要回答的问题只有一个：

> **一份框架无关的内核 + 一个具体框架的适配器，这条缝站得住吗？**

所以这一版刻意做了两件事：

1. 把「跟框架无关」的东西全部塞进 `src/core/`：动作描述、原语、注册表、权限、执行流水线、tool-calling 循环。
2. 把「跟 Vue 有关」的东西全部塞进 `src/adapters/`：`useAgentAction` / `useAgentState`，把 Vue 的挂载、卸载、响应式、元素 ref 翻译成 core 的接口。

`src/core/` 里**不允许出现任何 Vue 概念**。这是「将来能不能一份内核适配多个框架」的前提。

这一版做了什么：

- UI 原语表：`click` / `type` / `select` / `scroll` / `navigate`
- 页面快照（给模型看的「当前能做什么」）
- 7 步执行流水线 + 结构化错误
- 权限三态（`read` / `write` / `danger`），fail-closed
- tool-calling 循环，含死循环保护与错误预算
- 12 个离线用例（假 LLM，不联网）

这一版没做什么：

- 没有 demo 页面（`dev` 脚本存在但没有 `demo/` 目录）
- 没有元素级声明（那是 004）
- 没有 `press` 原语（那是 005）

## 快速上手

依赖装在仓库根，只装一次：

```bash
cd /Users/mac/Workspace/Projects/pageelf
pnpm install
```

跑这个案例：

```bash
pnpm --filter @pageelf/case-001-m1-core-vue test       # 12 个离线用例
pnpm --filter @pageelf/case-001-m1-core-vue typecheck
```

这一版靠测试说话，没有界面可点。

## 详细功能

### 1. 分层：core 与 adapter

```
src/core/types.ts        core 唯一认识的接口：Binding / StateExposure / Adapter / Primitive
src/core/registry.ts     注册表：bind / expose / snapshot / toolSchemas / onChange
src/core/primitives.ts   原语参数形状 + 合并 + 校验
src/core/policy.ts       权限决策
src/core/runtime.ts      执行流水线 + tool-calling 循环
src/core/errors.ts       结构化错误码
src/core/llm.ts          模型接口（可注入假实现）
src/adapters/vue.ts      Vue 适配器
src/adapters/dom.ts      框架无关的 DOM 原语执行
```

core 只认识 `Binding`：

```ts
interface Binding {
  descriptor: ActionDescriptor;   // id / primitive / description / kind / params
  isAvailable(): boolean;         // 此刻能不能用
  run(args: Record<string, unknown>): Promise<void>;
}
```

Vue 适配器的职责就是把「挂载 / 卸载 / ref / 响应式」翻译成这个接口：

```ts
import { createPageelfVue } from "./src/adapters/vue";

const pageelf = createPageelfVue();
app.use(pageelf.plugin);

// 组件内
const button = ref<HTMLButtonElement | null>(null);
pageelf.useAgentAction(button, {
  id: "open_settings",
  primitive: "click",
  description: "打开设置面板",
  kind: "read",
});
pageelf.useAgentState("cart", () => ({ count: count.value }), "购物车");
```

### 2. 执行流水线（7 步，永不抛给上层）

`runtime.execute(id, argsJson)` 的固定顺序：

1. 查绑定 —— 找不到 → `ACTION_NOT_FOUND`（**不兜底**）
2. 解析参数 —— 非法 JSON → `INVALID_ARGS`
3. 权限决策 —— 不通过 → `PERMISSION_DENIED`
4. 参数校验 —— 缺必填 → `INVALID_PARAMS`
5. 可用性检查 —— 不可用 → `ACTION_UNAVAILABLE`
6. 执行原语
7. 观察（`observe` 回调，例如等待路由跳转）

任何一步失败都返回 `{ error: { code, message } }`，而不是抛异常——循环不会因为一次动作失败而崩。

### 3. 权限：三态 + fail-closed

| kind | 行为 |
| --- | --- |
| `read` | 直接放行 |
| `write` | 已「始终允许」则放行，否则问用户 |
| `danger` | 强制问用户，且**不提供**「始终允许」 |

没有确认通道（`createPolicy(null)`）时，`write` / `danger` 一律拒绝。

### 4. tool-calling 循环

```ts
const runtime = createRuntime({ registry, policy, llm });
const answer = await runtime.run("帮我提交报销单");
```

循环里有三道保险：`maxTurns`（默认 10）、`loopThreshold`（同一动作同参数重复 3 次 → `LOOP_DETECTED`）、`errorBudget`（默认 4 次失败后要求模型直接作答）。

### 5. 未声明 = 不可见

快照只包含「已声明 + 此刻可用」的动作。模型调用不存在的动作只会拿到 `ACTION_NOT_FOUND`，框架不会猜、不会兜底。

## API 参考

### `createRegistry(): Registry`

| 成员 | 说明 |
| --- | --- |
| `bind(binding)` | 绑定一个动作，返回解绑函数；id 重复抛 `DUPLICATE_ACTION_ID` |
| `expose(exposure)` | 暴露一份状态，返回取消暴露函数 |
| `get(id)` | 取绑定 |
| `snapshot()` | `{ actions, state }`，只含此刻可用者 |
| `toolSchemas()` | 转成 OpenAI function-calling 的 tools 数组 |
| `onChange(listener)` | 订阅「世界变了」 |

### `createPolicy(confirm): Policy`

`confirm` 为 `(request) => Promise<boolean \| "always">`，或 `null`（一律拒绝）。返回值里带 `alwaysAllow: Set<string>`。

### `createRuntime(options): Runtime`

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `registry` | 必填 | |
| `policy` | 必填 | |
| `llm` | 必填 | `(messages, tools) => Promise<{ content?, toolCalls? }>` |
| `systemPrompt` | 内置 | |
| `observe` | — | 动作执行后的观察钩子 |
| `maxTurns` | 10 | |
| `loopThreshold` | 3 | |
| `errorBudget` | 4 | |
| `onEvent` | — | 观测事件流 |

返回 `{ execute(id, argsJson), run(userInput), snapshot() }`。

### `createPageelfVue(registry?): PageelfVue`

| 成员 | 说明 |
| --- | --- |
| `plugin` | `app.use(pageelf.plugin)` |
| `registry` | 底层注册表 |
| `useAgentAction(elRef, descriptor)` | 把一个元素声明成动作，随组件生命周期注册 / 注销 |
| `useAgentState(key, read, description?)` | 暴露响应式状态 |

### 原语

| primitive | 参数 | kind 下限 |
| --- | --- | --- |
| `click` | — | write |
| `type` | `{ text }` | write |
| `select` | `{ value }` | write |
| `scroll` | `{ to?: "top" \| "bottom" \| "element" }` | read |
| `navigate` | — | read |

### 错误码

`ACTION_NOT_FOUND` · `INVALID_ARGS` · `INVALID_PARAMS` · `PERMISSION_DENIED` · `ACTION_UNAVAILABLE` · `EXECUTION_FAILED` · `LOOP_DETECTED` · `DUPLICATE_ACTION_ID` · `DUPLICATE_STATE_KEY`

## 已知限制

- 只能靠 composable 声明动作，存量项目改造量大 → 这是 003 / 004 要解决的问题。
- DOM 原语是「模拟」还是「注入」在这里没有区分，也没有保真度标注 → 002 用实验回答，005 落地为 `fidelity`。
- 没有界面，看不到快照长什么样 → 003 起有左右两栏面板。

## 下一步

`cases/002-vue-trigger-lab`（用证据回答「怎么可靠触发」）。
