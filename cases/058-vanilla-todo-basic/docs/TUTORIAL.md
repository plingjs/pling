# 原生 JavaScript：从普通 DOM 到可执行动作

## 1. 介绍

这个案例回答一个问题：**一个没有框架的页面，怎样用最小改动让 agent 精确操作用户界面？**

业务仍然是普通 DOM + 本地数组。Pling 不接管状态、不要求重写事件、也不去猜选择器。
开发者只在已有元素上声明「它能做什么」，模型就只看到这些动作。

页面左侧是 Todo 业务，右侧是开发期动作测试台，右下角是完整的问答入口。
测试台用与 agent 相同的 `createExecutor` 执行动作，因此可以直接验证：

1. 动作有没有被正确注册；
2. 执行后 DOM 有没有真的变化；
3. 未声明 / disabled / 缺少前置条件的元素是否被正确排除。

问答入口则进一步验证：模型能不能通过同一份快照，先填输入框、再提交，真实改变左侧 DOM。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-058-vanilla-todo-basic dev
```

打开终端给出的 `/demo/` 地址，依次操作：

1. 点右下角「问助手」，说「新增一条写周报」；模型会依次调用填写与提交，左侧出现新行；
2. 说「把预约牙医标记完成」，看真实按钮被点击、动作高亮与列表变化；
3. 点「最近操作」，核对每一步的 id、参数、结果与状态；
4. 也可以在右侧 `composer_text` 参数框输入 `{"text":"写周报"}` 直接验证执行器；
5. 执行 `toggle@t2` / `remove@t2` / `clear_completed`，观察动作、记录与状态同步。

右侧「只读状态视图」展示模型能读到的 `todo` 数据。列表区域还会自动生成
`pling_scroll_todos` / `pling_reveal_todos` 这类探索动作。

## 3. 接入：实例、声明与生命周期

### 3.1 建实例

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling({
  derive: false,       // 可选：打开自动派生
  presence: true,      // 可选：执行时高亮真实目标
});
```

实例持有一个 `registry`、一个作用域 / 可见性控制器和一个存在感控制器。
动作执行、参数校验、权限、确认与错误码全部来自 `@plingjs/core`；
点击、填值、滚动、遮挡判定与派生来自 `@plingjs/dom`。

### 3.2 把一个元素声明成动作

```ts
const input = document.querySelector<HTMLInputElement>("[data-composer-input]")!;

const unbind = pling.tool(input, {
  id: "composer_text",
  desc: "填写要新增的待办内容",
  action: "fill",
  params: [{ name: "text", label: "待办内容" }],
});
```

`action: "fill"` 映射到共享 `type` 原语：聚焦、设置原生 value、派发 `input` 与 `change`。
因此业务侧原本监听 `input` 的代码不需要改。

按钮不需要写 `run`：agent 执行时就是调用元素自己的 `click()`，原来的事件监听照常触发。

```ts
pling.tool(submitButton, {
  id: "composer_submit",
  desc: "把输入框里的内容加进待办列表",
  available: () => (draft.trim() ? true : "输入框是空的，先填写待办内容"),
});
```

`available` 返回字符串时，这个字符串就是模型看到的原因；返回 `false` 表示当前不满足前置条件。

### 3.3 记录、区域与只读状态

每一行 DOM 声明为记录：

```ts
pling.record(li, {
  data: todo,
  label: `待办：${todo.text}`,
});
```

字段在每次快照时从同一个 `todo` 对象重新读取，所以勾选 / 改名不需要重新注册。

容器声明区域：

```ts
pling.scope(list, {
  id: "todos",
  label: "待办列表",
  description: "每一行是一条待办，包含内容与完成状态",
  role: "list",
});
```

`scope` 同时写入 `data-pling-scope`，后续绑定的子元素通过 `closest()` 自动继承。
区域不在视口内时自动出现 reveal 动作，容器还有没展示的内容时出现 scroll 动作。

当前状态用只读视图暴露：

```ts
pling.state("todo", () => ({
  total: todos.length,
  remaining: todos.filter((todo) => !todo.done).length,
  items: todos.map(({ id, text, done }) => ({ id, text, done })),
}), { description: "待办列表：总数、未完成数与每一条的内容 / 完成状态" });
```

**它只是读。** 要改状态仍然必须声明动作，这样权限与确认闸门不会被绕过。

### 3.4 函数级动作

没有 DOM 元素、但又需要让 agent 调用的操作，用 `pling.action`：

```ts
pling.action({
  id: "export_selected",
  desc: "导出当前选中的记录",
  kind: "read",
  run: () => exportSelected(),
});
```

它的参数校验、确认、钩子与审计与元素动作共用同一条流水线。

### 3.5 生命周期

`pling.tool` / `record` / `scope` / `state` / `action` 都返回解绑函数。动态行卸载时调用它；
整页结束时调用 `pling.destroy()`：

```ts
const unbindRemove = pling.tool(removeButton, {
  id: `remove@${todo.id}`,
  desc: `删除待办：${todo.text}（不可逆）`,
  kind: "danger",
});

// 行卸载
unbindRemove();
```

案例里的 `RowView.dispose()` 先移出 DOM，再注销记录与行内动作，避免派生器把正在注销的
按钮重新认出来。

### 3.6 浮动问答入口

业务只需多一行：

```ts
const dock = pling.dock({
  title: "Todo 助手",
  quick: ["新增一条「写周报」", "把「预约牙医」标记完成"],
});
```

入口默认收起，右下角显示「问助手」。展开后有两个页签：

- **对话**：只显示用户的话、模型的话、错误 / 拦截 / 接力提示，不铺工具参数；
- **最近操作**：一步一条，展示动作 id、参数、业务描述、结果与执行状态。

切页签时面板高度固定，页面不会突然上跳。动作执行时启动器上出现小黄点；运行中可停止，
也可以清空当前会话。确认与人工接力直接渲染在对话区，按钮回调接的是
`runtime.approvals` / `runtime.handoffs` 队列。

模型配置写在入口，只写一次：

```ts
const pling = createPling({
  agent: {
    config: { limits: { maxTurns: 100 } },
  },
});

pling.dock({ quick: ["新增一条「写周报」"] });
```

`.env.local` 里的 `VITE_AGENT_*` 由 agent 层统一解析；真实上线时把 `baseUrl` 指向自己的
薄 Node 层即可，浮窗与业务代码都不用改。案例的 Vite 配置提供了 `/llm` 同源代理示例。

`dock` 返回控制器，适合业务主动控制：

```ts
dock.open();
dock.close();
dock.isOpen();
dock.runtime;   // 高级场景：会话 / 限额 / telemetry
dock.destroy();
```

浮窗根节点带 `data-pling-ui`，所以自动派生会跳过整块 UI；`pling.destroy()` 也会顺手销毁 dock。

## 4. 执行与调试

动作测试台只做两件事：读快照、调执行器。

```ts
import { createExecutor, createPolicy } from "@plingjs/core";

const executor = createExecutor({
  registry: pling.registry,
  policy: createPolicy(async () => true), // 案例里「允许本次」；真实 agent 走确认闸门
});

await executor.execute("composer_submit", "{}");
```

测试台整块带 `data-pling-ignore`。打开 `derive: true` 后，测试台里的按钮不会进入动作清单；
业务按钮因为有显式 `pling.tool`，也不会被重复派生。原生页面通常 DOM 先于 `createPling`
存在，适配器会在显式声明时先让派生器释放该元素，再登记显式动作，避免
`DUPLICATE_ACTION_ID`。

## 5. API 参考

### `createPling(options?)`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `registry` | `Registry` | 新建 | 复用已有注册表 |
| `onWarn` | `(message) => void` | `console.warn` | 开发期告警 |
| `agent` | `AgentSetup` | 读环境变量 | 模型 / hooks / 确认 / 人工接力接线 |
| `revealSensitive` | `boolean` | `true` | 聊天中还原敏感值代号 |
| `defaultApproval` | `"kind" \| "danger"` | registry 当前值 | 未写 `confirm` 时的默认策略 |
| `scopes` | `ScopeControllerOptions` | 浏览器几何判定 | 可见性 / 遮挡判定注入点 |
| `presence` | `boolean \| PresenceOptions` | `true` | 动作存在感 |
| `derive` | `boolean \| DeriveOptions` | `false` | 自动派生 |

返回 `VanillaPling`：

| 方法 | 作用 |
| --- | --- |
| `tool(element, options)` | 声明元素动作，返回解绑函数 |
| `action(options)` | 声明函数级动作，返回解绑函数 |
| `record(element, value)` | 声明记录，返回解绑函数 |
| `scope(element, options)` | 声明区域，返回解绑函数 |
| `state(key, source, options?)` | 暴露只读状态，返回注销函数 |
| `setActiveScopes(ids)` | 手动设置活跃区域 |
| `dock(options?)` | 浮动问答入口，返回 `open / close / toggle / isOpen / destroy / runtime` |
| `derived()` | 取派生控制器；未开启时为 `null` |
| `destroy()` | 销毁 dock、注销全部声明并停掉观察器 |

### `tool` 的常用字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `desc` | `string` | 给模型的语义说明（必填） |
| `id` | `string` | 稳定动作 id；省略时自动生成 |
| `scope` | `string` | 显式作用域；省略时继承最近 `data-pling-scope` |
| `kind` | `"read" \| "write" \| "danger"` | 风险等级，默认 write |
| `confirm` | `boolean \| "always"` | 确认策略覆盖 |
| `action` | `"click" \| "fill" \| "select" \| "press" \| "hover"` | 原语覆盖 |
| `params` | `ParamDeclaration` | 参数 schema / 小写法 |
| `available` | `() => boolean \| string \| undefined` | 业务前置条件及原因 |
| `expect` | `Expectation` | 动作后的成功判据 |
| `handoff` | `boolean \| string \| object` | 人工接力 |
| `run` | `(value \| args) => unknown` | 注入实现；省略时走 DOM 原语 |

## 6. 已知限制

- 声明时机由开发者负责：元素必须已经挂载，动态插入的行需要重新调用 `pling.tool` / `record`。
- 没有编译器宏，因此没有 Vue / React 那种「随组件自动注册 / 注销」；请使用返回的解绑函数。
- 与另外两个适配器一样：输入、选择、拖拽、上传需要显式声明；自动派生只处理「点一下」。
- 同一个元素重复声明多个动作时，显式标记目前没有引用计数；不要在同一元素上叠多个 `tool`。
- 浮窗是原生 DOM 固定界面，不提供 Vue / React 插槽；需要完全自定义时读 `dock.runtime` 自建入口。

## 7. 验证

```bash
pnpm --filter @plingjs/case-058-vanilla-todo-basic test
pnpm --filter @plingjs/case-058-vanilla-todo-basic typecheck
pnpm --filter @plingjs/case-058-vanilla-todo-basic build
pnpm --filter @plingjs/vanilla test
pnpm check
```

测试覆盖：快照中的动作 / 记录 / 区域 / 状态、fill + 提交、行内切换与删除、
清除已完成、未注册动作不兜底、销毁注销、显式声明压过自动派生，以及
DOM 先于 `createPling` 存在时的派生顺序。原生浮窗另有 8 项测试，覆盖开关、连续动作、
最近操作、未配置提示、确认、人工接力、销毁与派生跳过；058 再用脚本模型验证「填表 → 提交」。
