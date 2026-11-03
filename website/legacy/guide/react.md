# React 接入

React 适配器当前提供：元素动作、函数级工具、记录、区域语义、只读状态视图、可见性 / 遮挡裁剪、动作存在感、悬浮问答入口与 L1 自动派生；执行仍由 `@plingjs/core` 完成。

> 这是多框架适配的进行中版本。L1 自动派生已与 Vue 共用 `@plingjs/dom` 的同一套规则；`AgentPanel` 仍未提供。

## 安装

```bash
pnpm add @plingjs/react @plingjs/core react
```

## 两步接线

```tsx
// main.tsx
import { createPling, PlingProvider } from "@plingjs/react";

const pling = createPling();

createRoot(document.getElementById("root")!).render(
  <PlingProvider pling={pling}>
    <App />
  </PlingProvider>,
);
```

```tsx
// App.tsx
import { usePlingTool } from "@plingjs/react";

function App() {
  const saveRef = usePlingTool<HTMLButtonElement>({
    id: "save",
    desc: "保存当前草稿",
  });

  return <button ref={saveRef} onClick={save}>保存</button>;
}
```

业务函数不用重写。`usePlingTool` 返回 ref；元素挂载时注册，卸载时注销。

## 输入框

```tsx
const textRef = usePlingTool<HTMLInputElement>({
  id: "composer_text",
  desc: "填写待办内容",
  action: "fill",
  params: [{ name: "text", label: "待办内容" }],
});

<input ref={textRef} value={text} onChange={(event) => setText(event.target.value)} />;
```

共享 `type` 原语使用原生 value setter，React 受控输入的 `onChange` 会正常收到值。

## 记录与区域

```tsx
function Row({ todo }: { todo: Todo }) {
  const record = usePlingRecord({ data: todo, label: `待办：${todo.text}` });
  const done = usePlingTool<HTMLButtonElement>({ id: `done@${todo.id}`, desc: "标记完成" });
  return <li ref={record}><span>{todo.text}</span><button ref={done}>完成</button></li>;
}

function List({ todos }: { todos: Todo[] }) {
  const scope = usePlingScope({ id: "todos", label: "待办列表", role: "list" });
  return <ul ref={scope}>{todos.map((todo) => <Row key={todo.id} todo={todo} />)}</ul>;
}
```

- `usePlingRecord` 让模型读得到每一行的字段；主键默认取 `id` / `key`，也可以显式给；
- 字段是实时读的，勾选 / 改名不需要重新注册；
- `usePlingScope` 的 label / description / role / 父级 / DOM 顺序会进页面结构；
- 子元素动作与记录自动继承最近作用域，模型能靠区域路径区分两个同名按钮。

## 自动派生（L1）

原生按钮不必逐个写 `usePlingTool`。打开派生后，框架会从 DOM 认出
`button` / `a[href]` / `input[type=submit|button|reset]`，按文案推 id 和说明；
记录行里的按钮自动带行身份。

```tsx
const pling = createPling({
  derive: { root: document.querySelector("#root")! },
});
```

```tsx
function Row({ todo }: { todo: Todo }) {
  const record = usePlingRecord({ data: todo, label: `待办：${todo.text}` });
  return (
    <li ref={record}>
      <button aria-label={todo.done ? "取消完成" : "标记完成"}>…</button>
      <button aria-label="删除">×</button>
    </li>
  );
}
// 得到 complete@t1 / cancel@t2 / remove@t1
```

- **显式声明永远优先**：同一元素有 `usePlingTool` 就不会再派生；
- **整块排除**：祖先加 `data-pling-ignore`；框架浮窗的 `data-pling-ui` 也会跳过；
- **危险文案**自动标 `danger`，确认闸门照常拦截；
- React 默认扫描 `document.body`，建议用 `derive.root` 收紧到应用挂载点；
- 输入、选择、拖拽、上传不会派生，仍需声明。

查看当前结果：

```ts
const pling = usePling();
pling.derived()?.ids();    // ['add', 'complete@t1', 'remove@t1', …]
pling.derived()?.sync();   // 手动重扫
```

完整规则见[自动派生（L1）](/guide/derivation)，可运行案例见 `cases/057-react-todo-derived`。

## 可见性、遮挡与探索

`usePlingScope` 与 Vue 的 `v-scope` 共用 `@plingjs/dom` 的同一个可见性控制器，
不需要开发者手动维护「当前哪个区域是活跃的」：

- 区域容器进入浏览器视口后自动变为活跃，子元素动作才进模型清单；
- 容器内滚出可视区的动作会被裁剪；行内动作仍可按 record 引用，执行前会先滚回来；
- 区域不在视口内时自动出现 `pling_reveal_<id>`；容器里还有没展示的内容时出现
  `pling_scroll_<id>`；
- 目标中心点被弹窗 / 遮罩盖住时，动作不进清单，`unavailable` 会说明被谁盖住；
  框架自己的聊天浮窗带 `data-pling-ui`，不算业务遮罩。

```tsx
// 业务侧不需要额外配置
const list = usePlingScope({ id: "todos", label: "待办列表", role: "list" });
```

普通业务不用关心观察器。只有在测试、无布局环境或要注入命中测试时才需要：

```tsx
const pling = createPling({
  scopes: { observer: null, visibility: "geometry", hitTest },
});
```

布局变化但观察器收不到时，可调 `pling.scopes.refresh()` 按当前几何重算活跃区域。

## 动作存在感与人工接力

动作执行时默认会在真实目标上画光圈，不需要开发者写任何声明：

- 圈住的是 `currentTarget()`，和点击 / 填值真正作用的是同一个元素；
- 最短显示 700ms，动作 20ms 就结束也不会只闪一下；
- 高亮层 `pointer-events: none` 且带 `data-pling-ui`，不挡操作、不进快照、不算遮挡；
- `handoff` 期间是 waiting 形态，一直亮到用户完成。

```tsx
const upload = usePlingTool({
  id: "upload_invoice",
  desc: "上传发票",
  handoff: "请选择发票文件，然后点「我已完成」",
});
```

`handoff` 支持 `true` / 字符串，或 `{ reason, expect, steps, timeout }`。有它时
`run` 不执行，`confirm` 也不再单独询问。

```tsx
// 关掉
createPling({ presence: false });

// 聚光
createPling({ presence: { effect: "spotlight" } });

// 自定义星星 / 气泡
createPling({
  presence: { render: (el, state) => myNode(el, state) },
});
```

## 状态视图

动作告诉模型「能做什么」，状态告诉它「现在是什么样」。两者要一起给：
只看动作，模型不知道搜索框 / 筛选器当前的值，容易一路把列表筛空；
只看状态，又没有办法改变它。

```tsx
const [filter, setFilter] = useState("all");
const remaining = todos.filter((todo) => !todo.done).length;

usePlingState("todo", () => ({
  filter,
  total: todos.length,
  remaining,
  items: todos.map(({ id, text, done }) => ({ id, text, done })),
}), { description: "待办当前的筛选、计数与每一条内容" });
```

- 读取函数每次组装快照都会重新执行，状态变化不需要重新注册；
- 只挑对 agent 有意义的值，**不要把整个 Redux / Zustand store 倒进去**；
- 这是只读通道。要改状态，必须用 `usePlingTool` / `useAgentTool` 声明动作，
  权限与确认闸门才不会被绕过；
- 数组等大结构仍会走有界序列化，超出上限会留下「还有多少」的说明。

老项目可以不动业务组件，在 `main.tsx` 里一次性登记：

```tsx
const off = exposePlingState(pling, "filters", () => ({
  status: store.getState().status,
  count: store.getState().visible.length,
}), { description: "列表当前的筛选与条数" });
```

同 key 重复登记会立刻报错，避免后注册者悄悄覆盖前一个视图。

## 没有按钮的动作

```tsx
useAgentTool({
  id: "export_selected",
  desc: "导出选中的记录",
  params: [{ name: "format", label: "格式", options: ["csv", "json"] }],
  run: ({ format }) => exportSelected(String(format)),
});
```

## 悬浮问答入口

业务页面接好动作后，在入口放一个 `<AgentDock />`：

```tsx
import { AgentDock } from "@plingjs/react";

<PlingProvider pling={pling}>
  <App />
  <AgentDock title="页面助手" quick={["把第一条标记完成", "添加一条「写周报」"]} />
</PlingProvider>
```

- 右下角悬浮按钮，点开后是固定高度的浮窗；
- 「对话」页签只显示人话与确认条，不刷动作流水；
- 「最近操作」页签逐条显示动作 id、参数、成功 / 失败 / 被拦截；
- 确认与人工接力会自动接管，不需要业务再接线；
- 模型配置默认读 `.env.local` 的 `VITE_AGENT_*`，也可以走应用级
  `createPling({ agent: { config, llm, hooks } })`。

需要完全自定义外壳时，用 `<AgentChat>`（纯展示）配合 `createAgentRuntime()`；
它和 `<AgentDock>` 共用同一套 agent 层，不含第二套会话逻辑。

## 语言与主题

React 与 Vue / Vanilla 共用 `@plingjs/ui`，默认英文：

```tsx
const pling = createPling({
  ui: {
    locale: "zh-CN",
    theme: { mode: "dark", tokens: { colorPrimary: "#2e9df7" } },
    classNames: { launcher: "brand-launcher" },
  },
});

pling.ui.setLocale("en-US"); // 原地更新，不重挂载
pling.ui.setTheme("light");
```

`classNames` 的四个槽位（`dock` / `panel` / `launcher` / `chat`）与 Vue、Vanilla 同名。
业务文案不会被框架翻译。完整说明见[界面语言与主题](/guide/theme-i18n)。

## 与 Vue 共用什么

- `@plingjs/core`：注册表、参数校验、权限、确认、执行流水线、错误码；
- `@plingjs/dom`：目标解析、可用性判定、UI 原语、滚动登记、可见性控制器、存在感与 L1 派生。
- `@plingjs/agent`：会话循环、事件流、最近操作、确认与人工接力、限额读数。
- `@plingjs/ui`：message catalog、locale 解析、主题 token 与共享订阅控制器。

React 适配器只翻译 ref / 生命周期 / 最新闭包，不含第二套执行逻辑；状态读取、可见性判定与动作高亮也走同一个 registry / DOM 控制器。

## 验证

仓库案例：`cases/056-react-todo-basic`（显式声明）、`cases/057-react-todo-derived`（L1 派生）。

```bash
pnpm --filter @plingjs/case-056-react-todo-basic dev
pnpm --filter @plingjs/case-056-react-todo-basic test
pnpm --filter @plingjs/case-057-react-todo-derived dev
pnpm --filter @plingjs/case-057-react-todo-derived test
```
