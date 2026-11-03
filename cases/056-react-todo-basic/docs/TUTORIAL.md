# React：从 Todo 到可执行动作

## 1. 介绍

这个案例回答一个问题：**已有 React 页面，怎样用最小改动让 agent 精确操作用户界面？**

业务仍然是 React 组件 + 本地 `useState`。Pling 不接管状态、不要求 Redux/Zustand，也不去猜 DOM。开发者显式声明「哪些元素能做什么」，模型只看到这些动作。

右侧是开发期动作检查器。它列出当前快照里的动作，并用与 agent 相同的执行流水线执行。
页面右下角还有一个 `<AgentDock>` 悬浮聊天入口，用真模型做连续操作。两者共用同一个注册表。
这样你可以分别验证：

1. 动作有没有被正确注册；
2. 执行后业务有没有真的变化；
3. 未声明 / disabled / 不满足前置条件的元素是否被正确排除。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-056-react-todo-basic dev
```

打开终端给出的 `/demo/` 地址。

操作顺序：

1. 在右侧找到 `composer_text`，输入 `{"text":"写周报"}`，点「执行」；
2. 执行 `composer_submit`；
3. 左侧出现「写周报」；
4. 执行 `remove@t2`，第二行「给猫买猫粮」消失。

第 4 步的动作是 `danger`，但案例测试台使用了「允许本次」的本地策略；真实 Agent 会走确认闸门。
右侧「只读状态视图」可以展开，直接看到模型拿到的 `todo` 数据（总数、未完成数与每一条内容）。

再点右下角「问助手」，直接说：

```text
添加一条「写周报」，然后把第二条标记完成
```

模型会调用 `composer_text` / `composer_submit` / `toggle@t2`；过程不刷在对话里，
点「最近操作」可以看到每一步的动作 id、参数与结果。

案例已带 `.env.local`（dev proxy 到 DeepSeek）；换模型就改 `.env.local`，
格式见 `.env.example`。

## 3. 接入：实例、声明与入口

### 3.1 入口：创建实例并包住 React 树

```tsx
// demo/main.tsx
import { createPling, PlingProvider } from "@plingjs/react";

const pling = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createRoot(document.getElementById("root")!).render(
  <PlingProvider pling={pling}>
    <TodoApp />
  </PlingProvider>,
);
```

`createPling()` 默认从 `VITE_AGENT_*` 读取审批配置；也可以显式覆盖：

```tsx
createPling({ agent: { config: { defaultApproval: "kind" } } });
```

案例 demo 把 `maxTurns` 放宽到 100，避免长任务在演示中途耗尽步数；生产环境默认是 10，
应按任务复杂度单独配置，不建议沿用 demo 预算。

### 3.2 元素：一个 hook 加一个 ref

```tsx
const submitRef = usePlingTool<HTMLButtonElement>({
  id: "composer_submit",
  desc: "把输入框里的内容加进待办列表",
  available: () => (draft.trim() ? true : "输入框是空的，先填写待办内容"),
});

return <button ref={submitRef} onClick={addTodo}>新增</button>;
```

没有包装组件、没有改 `addTodo`。agent 执行这个动作时，走的就是 `addTodo` 原本的 React 事件路径。

输入框同理：

```tsx
const composerRef = usePlingTool<HTMLInputElement>({
  id: "composer_text",
  desc: "填写要新增的待办内容",
  action: "fill",
  params: [{ name: "text", label: "待办内容" }],
});

return <input ref={composerRef} value={draft} onChange={(event) => setDraft(event.target.value)} />;
```

`params` 让模型知道这个动作需要 `text`，检查器也会显示参数框。
`action: "fill"` 映射到共享 `type` 原语：聚焦、设置原生 value、派发 `input` 与 `change`。React 受控输入也能收到 `onChange`。

### 3.3 入口：一个 `<AgentDock />`

```tsx
import { AgentDock } from "@plingjs/react";

<PlingProvider pling={pling}>
  <TodoApp />
  <AgentDock
    title="Todo 助手"
    quick={["添加一条「写周报」", "删除第二条待办", "把第一条标记完成"]}
  />
</PlingProvider>
```

会话循环、事件流、确认闸门、人工接力、最近操作和限额读数都在 `@plingjs/agent` 里，
React 组件只做渲染。模型配置默认读 `.env.local` 的 `VITE_AGENT_*`；
也可以应用级给 `createPling({ agent: { config, llm, hooks } })`。

### 3.4 让模型读得到、分得清

每行声明一条记录：

```tsx
function TodoRow({ todo }) {
  const record = usePlingRecord({ data: todo, label: `待办：${todo.text}` });
  return <li ref={record}>…</li>;
}
```

容器声明区域：

```tsx
const listScope = usePlingScope<HTMLUListElement>({
  id: "todos",
  label: "待办列表",
  description: "每一行是一条待办，包含内容与完成状态",
  role: "list",
});

return <ul ref={listScope}>{todos.map((todo) => <TodoRow key={todo.id} todo={todo} />)}</ul>;
```

记录让模型知道「这一行是什么」，区域让模型知道「这一块是做什么的」。
行内动作和记录都会自动继承最近的 `usePlingScope`，所以两个同名按钮可以靠区域路径区分。

### 3.5 让模型知道「现在是什么状态」

动作只回答「能做什么」。如果模型看不到筛选、计数和每一条的当前值，它就会靠猜，
甚至为了找目标一路把列表筛空。只读状态视图补上这一半：

```tsx
usePlingState("todo", () => ({
  total: todos.length,
  remaining,
  items: todos.map(({ id, text, done }) => ({ id, text, done })),
}), { description: "待办列表：总数、未完成数与每一条的内容 / 完成状态" });
```

读取函数每次组装快照都会重新执行，所以勾选、删除、新增之后不用重新注册。
它**只能读**；写入仍然走 `usePlingTool` 声明的动作，权限与确认闸门不会被绕过。

问「哪条还没完成？」时，模型现在能直接从 `todo.items` 回答，而不是逐行猜。

### 3.6 区域可见性、遮挡与探索

列表现在有 5 条，容器固定高度并可滚动。`usePlingScope` 复用 `@plingjs/dom` 的
可见性控制器，开发者不需要写「当前哪些区域活跃」：

- 区域进入浏览器视口后才活跃，子元素动作才会进模型清单；
- 滚出列表可视区的行内动作会被裁剪，但模型仍可按 `remove@t5` 这样的 record 引用它，
  执行前框架会先滚回来；
- 区域不在视口内时出现 `pling_reveal_todos`；列表还有没展示的内容时出现
  `pling_scroll_todos`；
- 动作被弹窗 / 遮罩盖住时，它不进清单，`unavailable` 里写清被谁盖住；
  `<AgentDock>` 自己的浮窗带 `data-pling-ui`，不算业务遮罩。

业务代码只多了一个 `usePlingScope`，没有 IntersectionObserver、没有手写裁剪。

### 3.7 动作存在感与人工接力

让 agent 或右侧测试台执行一个动作，真实目标上会出现光圈（默认 700ms，不挡操作、不进快照）。
这不是业务代码画的：`usePlingTool` 注册时把元素交给 action，执行器在开始 / waiting / 结束时
报状态，`@plingjs/dom` 负责画。

```tsx
// 默认就开；想换画法 / 关掉：
createPling({ presence: { effect: "spotlight" } });
createPling({ presence: false });
```

需要用户亲手做的步骤用 `handoff`：

```tsx
const upload = usePlingTool({
  id: "upload_invoice",
  desc: "上传发票",
  handoff: "请选择发票文件，然后点「我已完成」",
});
```

有 `handoff` 时 `run` 不执行、`confirm` 不再单独询问；光圈会保持 waiting 形态，
直到用户在聊天窗口完成接力。React 侧和 Vue 共用同一个存在感控制器与层级常量。

## 4. 详细功能

### 4.1 原语自动推断

| 元素 | 默认原语 |
| --- | --- |
| `<button>` / 普通元素 | `click` |
| `<input type="text">` / `<textarea>` | `type` |
| `<input type="checkbox">` / `radio` | `click` |
| `<select>` | `select` |

需要覆盖时写 `action: "click" | "fill" | "select" | "press" | "hover"`。

### 4.2 风险与确认

```tsx
usePlingTool({ id: "remove@t2", desc: "删除待办（不可逆）", kind: "danger" });
```

- 省略 `kind` 按 fail-closed 视为 `write`，且动作不能低于原语下限；
- `danger` 默认每次都问；
- `confirm: false` 是明确担保，`confirm: true` 可把读动作升级为要确认。

### 4.3 可用性与原因

```tsx
available: () => (canSubmit ? true : "先填写内容，再提交")
```

不可用时动作不进 `actions`，但原因会进入 `unavailable`，模型能据此先补齐前置条件。disabled / inert / aria-hidden 等浏览器硬事实由 `@plingjs/dom` 统一判定。

### 4.4 函数级动作

没有按钮、但有业务实现的工具用 `useAgentTool`：

```tsx
useAgentTool({
  id: "export_selected",
  desc: "导出当前选中的待办",
  params: [{ name: "format", label: "格式", options: ["csv", "json"] }],
  run: ({ format }) => exportTodos(format),
});
```

它和 DOM 动作共用参数校验、权限、确认、执行结果与错误码。

## 5. API 参考

### `createPling(options?)`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `registry` | `Registry` | 复用已有注册表（测试 / 多适配器） |
| `onWarn` | `(message) => void` | 开发期告警出口 |
| `agent` | `AgentSetup` | 应用级问答接线：`config` / `llm` / `hooks` / 确认通道 |
| `revealSensitive` | `boolean` | 聊天里把敏感值代号还原成真值，默认 `true` |

返回 `{ registry, scopes, presence, setActiveScopes, destroy, warn, agent?, revealSensitive }`。

### `usePlingTool<T>(options)`

返回 `RefCallback<T>`，在元素挂载时绑定、卸载时解绑。声明变化时会自动重注册；执行函数通过 ref 读取最新闭包，不会因为 React 每次渲染新建函数而失效。

| 字段 | 说明 |
| --- | --- |
| `id` | 稳定动作 id；省略时按 hook 实例生成 |
| `desc` | 必填，模型唯一的语义来源 |
| `kind` / `confirm` | 风险与确认策略 |
| `action` / `key` | 原语覆盖；`press` 可指定键 |
| `fidelity` / `target` / `autoTarget` | 目标解析控制 |
| `available` | 业务前置条件，可返回原因 |
| `params` / `run` | 参数声明与注入实现 |
| `expect` | 动作后的成功判据 |
| `handoff` | 人工接力：`true` / 说明字符串 / `{ reason?, expect?, steps?, timeout? }` |

### `useAgentTool(options)`

注册 `primitive: "call"` 的函数级动作，随组件卸载自动解绑。字段与元素动作同义，另有必填 `run(args)`。

### `<AgentDock>` / `<AgentChat>`

`<AgentDock>` 是悬浮入口（对话 + 最近操作 + 确认 + 人工接力）；
`<AgentChat>` 是纯展示聊天组件，想完全自己控制外壳时配合 `createAgentRuntime()` 使用。
完整 props 见 `website/reference/react-adapter.md`。

### `usePlingRecord(value)` / `usePlingScope(options)`

`usePlingRecord` 注册一行可读数据（实时读字段，返回 ref）；
`usePlingScope` 注册区域语义（label / description / role / parent / DOM 顺序，返回 ref）。
两者的归一化都在 `@plingjs/core`，与 Vue 的 `v-record` / `v-scope` 同义。

### `usePlingState(key, source, options?)` / `exposePlingState(...)`

登记只读状态视图。`source` 可以是当前值，或每次快照重新求值的读取函数（推荐）。
`usePlingState` 随组件卸载注销；`exposePlingState` 用于入口文件的应用级登记，
业务组件零改动。值会走有界序列化；同 key 重复登记会抛错。
写入不在这里，必须声明成动作。

## 6. 底层原理

注册链路：

```text
usePlingTool(options)
  → ref 挂载
  → 推断原语 + 解析目标 + 生成 schema
  → registry.bind(Binding)
  → 快照出现 ActionView
```

执行链路完全在 `@plingjs/core`：

```text
executor.execute(id, args)
  → 找 Binding
  → 参数校验
  → 权限 / 确认
  → isAvailable
  → binding.run
  → expect / diff / 回执
```

React 适配器只负责生命周期与 ref；DOM 原语、目标解析和可用性判定在 `@plingjs/dom`，与 Vue 共用。

## 7. 如何验证

```bash
pnpm --filter @plingjs/case-056-react-todo-basic test
```

- `todo.test.tsx`：输入、提交、行内删除、未注册动作不兜底、只读状态视图；
- `packages/react/test/visibility.test.tsx`：容器视口裁剪、区域活跃、遮挡原因、探索动作与框架浮窗豁免；
- `packages/react/test/presence.test.tsx`：光圈 / 最短显示、真实目标、handoff waiting、关闭开关与自定义 render；
- `parity.test.tsx`：React / Vue 的动作投影、成功结果、`ACTION_NOT_FOUND` 与 disabled 行为一致；
- `typecheck` 与 `build` 守住发布链路。

## 8. 已知限制

当前还不做：存在感、自动派生与跨 iframe。它们会以独立切片增加，并优先复用 `core / agent / dom`，不复制 Vue 适配器。
