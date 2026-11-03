# 原生 JS 接入

`@plingjs/vanilla` 给没有 Vue / React 的页面提供同一套能力：元素动作、函数级动作、记录、区域语义、只读状态视图、可见性 / 遮挡裁剪、动作存在感、L1 自动派生与浮动问答入口。执行仍由 `@plingjs/core` 完成，DOM 行为仍由 `@plingjs/dom` 完成，会话循环与确认 / 接力由 `@plingjs/agent` 复用。

## 安装

```bash
pnpm add @plingjs/vanilla @plingjs/core
```

## 两步接线

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling();
```

元素挂载后声明动作。按钮不用包装、不用改写 `addEventListener`：

```html
<button id="save">保存草稿</button>
```

```ts
const unbind = pling.tool(document.querySelector("#save")!, {
  id: "save",
  desc: "保存当前草稿",
});
```

`pling.tool` 返回解绑函数；元素卸载时调用它。整页结束时调用 `pling.destroy()`。

## 一行接入问答入口

动作声明完成后，加一个浮动入口：

```ts
pling.dock({
  title: "Todo 助手",
  quick: ["新增一条「写周报」", "删除「给猫买猫粮」"],
});
```

右下角会出现「问助手」。对话只保留模型的话与关键提示；每次动作的 id、参数、结果和状态在
「最近操作」页签里；模型、上下文与轮数限额读数固定在该页签顶部。确认、人工接力、清空、停止都和 Vue / React 版本同义。

模型配置在入口写一次，也可直接注入自己的薄 Node 层或测试模型：

```ts
const pling = createPling({
  agent: {
    config: { limits: { maxTurns: 100 } }, // 演示用；生产默认 10
  },
});
```

`.env.local` 读取 `VITE_AGENT_BASE_URL` / `VITE_AGENT_MODEL` / `VITE_AGENT_API_KEY` 等变量。
浏览器直连第三方模型失败时，按[薄 Node 网关](/guide/node-gateway)做同源代理。

## 输入框

输入类不会被 L1 派生，必须声明 `fill`：

```ts
pling.tool(document.querySelector("#composer")!, {
  id: "composer_text",
  desc: "填写待办内容",
  action: "fill",
  params: [{ name: "text", label: "待办内容" }],
});
```

执行时走共享 `type` 原语：聚焦、设置原生 value、派发 `input` 与 `change`。页面里原本监听 `input` 的逻辑会正常收到值。

## 记录与区域

```ts
pling.scope(list, {
  id: "todos",
  label: "待办列表",
  description: "每一行是一条待办",
  role: "list",
});

for (const todo of todos) {
  const row = document.querySelector(`[data-todo="${todo.id}"]`)!;
  pling.record(row, { data: todo, label: `待办：${todo.text}` });
  pling.tool(row.querySelector(".remove")!, {
    id: `remove@${todo.id}`,
    desc: `删除待办：${todo.text}（不可逆）`,
    kind: "danger",
  });
}
```

- 记录字段在快照组装时实时读取；
- 子元素自动继承最近的 `data-pling-scope`；
- 区域不在视口内时自动生成 reveal 动作；容器还有没展示的内容时生成 scroll 动作；
- 被弹窗 / 遮罩盖住时动作不进清单，并给出原因。

## 只读状态

```ts
pling.state("todo", () => ({
  total: todos.length,
  remaining: todos.filter((todo) => !todo.done).length,
}), { description: "当前待办统计" });
```

读取函数每次快照重新执行。写入仍然只能走声明的动作，权限与确认闸门不会被绕过。

## 函数级动作

```ts
pling.action({
  id: "export_selected",
  desc: "导出当前选中的记录",
  kind: "read",
  run: () => exportSelected(),
});
```

参数校验、确认、钩子与审计和元素动作共用同一条执行流水线。

## 自动派生（L1）

```ts
const pling = createPling({
  derive: { root: document.querySelector("#app")! },
});
```

原生 `<button>` / `a[href]` / `input[type=submit|button|reset]` 会按文案生成动作。
`pling.record` 的行身份会进入派生 id（`remove@t1`）。

- 显式 `pling.tool` 永远优先；DOM 先于 `createPling` 存在也能正确接管；
- 整块排除用祖先上的 `data-pling-ignore`；
- 输入、选择、拖拽、上传不派生；
- 危险文案自动标 `danger`，确认闸门照常拦截。

查看当前结果：

```ts
pling.derived()?.ids();
pling.derived()?.sync();
pling.derived()?.stop();
```

完整规则见[自动派生（L1）](/guide/derivation)。

## 执行与调试

测试台或自定义入口用同一个执行器：

```ts
import { createExecutor, createPolicy } from "@plingjs/core";

const executor = createExecutor({
  registry: pling.registry,
  policy: createPolicy(async () => true), // 开发期本地策略
});

await executor.execute("composer_submit", "{}");
```

可运行案例：`cases/058-vanilla-todo-basic`。API 全表见[原生 JS API](/reference/vanilla)。

## 语言与主题

原生入口与 Vue / React 共用 `@plingjs/ui`，默认英文：

```ts
const pling = createPling({
  ui: {
    locale: "zh-CN",
    theme: { mode: "dark", tokens: { colorPrimary: "#2e9df7" } },
    classNames: { launcher: "brand-launcher" },
  },
});

pling.ui.setLocale("en-US"); // 已挂载的 dock 原地重绘
pling.ui.setTheme("light");
```

业务文案仍由页面自己的 i18n 管理。完整说明见[界面语言与主题](/guide/theme-i18n)。
