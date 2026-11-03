# 混合框架页面：一个页面，三种前端

## 1. 介绍

真实企业页面很少「纯」到底：老后台可能是一块 Vue，新审批流是 React，运营弹窗由原生 JS 维护。
如果每个适配器各建一份注册表、各放一个问答入口，模型看到的就不是一个页面，而是三个互不相干的小世界。

`060` 解决这个问题：

> **三种框架各自声明，页面只保留一份运行时、一份动作世界、一个问答入口。**

Vue 岛继续用 `v-tool`，React 岛继续用 `usePlingTool`，原生岛继续用 `pling.tool()`；
它们都通过 `shared` 接到同一个 `PlingPage`。业务组件不需要知道其他框架的存在。

这和 [`059`](../../059-cross-adapter-contract/docs/TUTORIAL.md) 不同：059 验证同一份业务换三种
适配器后契约一致；060 验证三个不同业务在同一页面里**同时存在**。

## 2. 快速上手

```bash
pnpm --filter @plingjs/case-060-mixed-framework-page test
pnpm --filter @plingjs/case-060-mixed-framework-page dev -- --host 127.0.0.1 --port 5190 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。

验证顺序：

1. 页面应同时出现 Vue 待办、React 审批、原生 JS 通知三个岛；
2. 下方检查器应同时列出 `vue-todos`、`react-approvals`、`vanilla-notices` 三个区域；
3. 在右下角问「新增一条 Vue 待办『写周报』」，左侧待办应出现新行；
4. 再问「批准 React 里的差旅报销」，React 岛状态应变成「已通过」；
5. 再问「发布一条通知：今晚 20:00 发布」，原生岛应出现新通知；
6. 整个过程中检查器始终只有一份 registry，问答入口也只有一个。

## 3. 接线：先建页面运行时

入口只有四行核心代码：

```ts
import { createPling as createReactPling } from "@plingjs/react";
import { createPling as createVanillaPling, createPlingPage } from "@plingjs/vanilla";
import { createPling as createVuePling } from "@plingjs/vue";

const page = createPlingPage();

const vuePling = createVuePling({ shared: page });
const reactPling = createReactPling({ shared: page });
const vanillaPling = createVanillaPling({ shared: page });
```

`createPlingPage()` 持有两样全页唯一的东西：

| 成员 | 作用 |
| --- | --- |
| `registry` | 所有动作、记录、区域与页面状态的唯一注册表 |
| `scopes` | 所有岛共享的可见性 / 遮挡判定与活跃区域 |
| `destroy()` | 停掉页面级观察器并清空活跃区域，可重复调用 |

`createPlingPage` 由三个适配器包重新导出；只接一个适配器时也可以从该包导入。

`shared` 是互斥选项：既然 registry 与 scopes 已由页面统一持有，就不能再同时传
`registry` 或 `scopes`。冲突会直接抛错，避免出现「看似共享、实际各用一份」的隐性 bug。

## 4. 三个岛怎么挂载

### 4.1 Vue：照常装插件

```ts
const vue = createApp(App);
vue.use(vuePling.plugin);
vue.mount("#app");
```

Vue 岛内部仍然写 `v-tool` / `v-record` / `v-scope`：

```vue
<section v-scope="{ id: 'vue-todos', label: 'Vue 待办', role: 'list' }">
  <input v-model="draft" v-tool="textTool" @keydown.enter.prevent="add" />
  <button v-tool="addTool" @click="add">添加</button>
  <li
    v-for="todo in todos"
    :key="todo.id"
    v-record="{ data: todo, label: `待办：${todo.text}` }"
  >
    <button v-tool="todo.toggleTool" @click="toggle(todo.id)">{{ todo.text }}</button>
  </li>
</section>
```

框架只多了一条 `shared` 接线，业务函数和模板习惯都没有改变。

### 4.2 React：Provider 拿共享实例

```tsx
const root = createRoot(document.querySelector("#react-root")!);
root.render(
  <PlingProvider pling={reactPling}>
    <ApprovalIsland />
  </PlingProvider>,
);
```

React 岛内部继续用 ref 声明，所有 hook 都在组件顶层调用：

```tsx
function ApprovalRow({ item }: { item: Approval }) {
  const record = usePlingRecord<HTMLLIElement>({ data: item });
  const pending = item.status === "pending";
  const approve = usePlingTool<HTMLButtonElement>({
    id: `react_approve@${item.id}`,
    desc: `批准「${item.title}」`,
    available: () => pending || "这条审批已经处理",
  });

  return (
    <li ref={record}>
      <span>{item.title}</span>
      <button ref={approve} disabled={!pending} onClick={() => approveItem(item.id)}>
        批准
      </button>
    </li>
  );
}
```

### 4.3 原生 JS：显式声明并解绑

```ts
const pling = vanillaPling;
const input = host.querySelector<HTMLInputElement>("[data-notice-input]")!;
const add = host.querySelector<HTMLButtonElement>("[data-notice-add]")!;

const offText = pling.tool(input, {
  id: "vanilla_notice_text",
  desc: "填写运营通知",
  action: "fill",
  params: [{ name: "text", label: "通知内容" }],
});

const offAdd = pling.tool(add, {
  id: "vanilla_notice_add",
  desc: "发布输入框里的运营通知",
  available: () => (input.value.trim() ? true : "输入框为空，先填写通知"),
});

// 卸载时逐个调用
offText();
offAdd();
```

三个岛的动作 id 分别带 `vue_` / `react_` / `vanilla_` 前缀。因为 registry 是整页共享的，
**id 冲突不再按岛隔离，而是整页 fail-closed**。

## 5. 一个入口，操作整页

只在原生实例上挂一次 dock：

```ts
const dock = vanillaPling.dock({
  title: "混合页面助手",
  quick: [
    "新增一条 Vue 待办「写周报」",
    "批准 React 里的差旅报销",
    "发布一条通知：今晚 20:00 发布",
  ],
});
```

为什么挂在原生实例上也可以看到三个岛？因为 `dock` 用的是 `vanillaPling.registry`，而它就是
`page.registry`。会话、执行器与提示词只关心这份注册表，不关心动作来自哪个框架。

反过来，在 Vue / React 的 `<AgentDock>` 上也会得到同一份世界。建议一个页面**只挂一个入口**；
多个入口会各自维护会话历史与确认队列，用户体验会分裂。

模型配置只写在创建入口的那一侧即可：

```ts
const vanillaPling = createVanillaPling({
  shared: page,
  agent: {
    config: {
      limits: { maxTurns: 100 }, // 仅 demo；框架生产默认是 10
      systemPrompt: "按区域动作 id 精确操作，不要猜测未声明控件。",
    },
  },
});
```

各适配器自己的 `presence` / `derive` 仍分别生效；共享的只有 registry 与 scopes。

## 6. 生命周期与销毁顺序

正确顺序是先销毁各岛与入口，最后销毁页面：

```ts
dock.destroy();
disposeVanilla();          // 解绑原生声明
reactRoot.unmount();       // 解绑 React ref
vue.unmount();             // 解绑 Vue 指令
vuePling.destroy();
reactPling.destroy();
vanillaPling.destroy();
page.destroy();            // 最后停页面观察器
```

适配器 `destroy()` **不会**销毁共享 scopes，否则先卸载一个岛就会让其他岛失去可见性判定。
页面级观察器只由 `page.destroy()` 停止。

单岛卸载是独立行为：卸载 Vue 岛只移除 Vue 的动作、记录与 `vue-todos` 区域；React 与原生岛
继续工作。案例的第三项测试专门钉住这一点。

## 7. 测试验证了什么

运行：

```bash
pnpm --filter @plingjs/case-060-mixed-framework-page test
```

5 项集成测试：

1. 三个适配器拿到同一个 `registry` / `scopes`，快照同时包含三组动作、记录与区域；
2. 同一个执行器连续操作三个岛，动态状态立即进入同一份快照；
3. 卸载一个岛不影响其他岛；
4. 跨岛动作 id 重名时 fail-closed，不会悄悄覆盖；
5. 一个 `dock()` + 脚本模型可以连续操作三个岛。

类型与构建：

```bash
pnpm --filter @plingjs/case-060-mixed-framework-page typecheck
pnpm --filter @plingjs/case-060-mixed-framework-page build
```

## 8. 已知限制

- **动作 id 必须整页唯一**。共享 registry 不会按岛自动加命名空间；需要开发者用前缀或稳定业务 id。
- 每个适配器仍各自创建一个 presence 控制器；视觉高亮可以工作，但没有页面级的统一调度器。
- 本案例只覆盖同一文档内的混合挂载；iframe、Shadow DOM 与跨页面远程会话由独立案例处理。
- 只验证 jsdom 集成与真实浏览器 demo 的主路径，不包含视觉回归或复杂遮挡压力测试。
- 共享的是运行时，不是框架实例：Vue 组件仍由 Vue 管理，React 组件仍由 React 管理，不会互相劫持生命周期。

## 9. 与其它案例的关系

- `059`：同一份业务分别落在三端，验证契约一致；
- `060`：三个不同业务同时落在一个页面，验证运行时合并；
- `056` / `057`：React 声明与派生细节；
- `058`：原生 JS 声明与 dock 细节。

下一步优先补动作 id 命名空间、iframe / Shadow DOM 投影与远程会话边界。
