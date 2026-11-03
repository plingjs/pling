# 混合框架页面

这一页讲一个具体场景：**同一个页面里同时有 Vue、React 和原生 JS，怎样让 Agent 把它们看成一个页面？**

结论是 `createPlingPage()`。它只做一件事：给整页提供同一份 `registry` 和同一套区域 / 可见性判定。
三个适配器仍然按各自习惯声明动作，但共用一个动作世界和一个问答入口。

完整示例：`cases/060-mixed-framework-page`。

## 什么时候需要它

| 页面情况 | 建议 |
| --- | --- |
| 纯 Vue / 纯 React / 纯原生 JS | 直接用对应适配器的 `createPling()`，不需要页面运行时 |
| 微前端、老后台嵌新模块、同一页多个 React root + Vue island | 用 `createPlingPage()` + `shared` |
| 同一业务分别做 Vue / React / JS 三套实现 | 先看[跨适配器一致性](/guide/consistency)，再按本页组合 |
| 同源 iframe 或 open Shadow DOM | 用[页面投影](/guide/projection)：`createPlingPage()` + 显式共享 / 组合树，仍然只有一份 registry |
| 跨域 iframe 或远程页面 | 不自动合并；跨域走 Surface / `postMessage` 桥，远程会话单独设计 |

## 快速上手

先建一个页面运行时，再把同一实例传给三个适配器：

```ts
import { createPling as createReactPling } from "@plingjs/react";
import { createPling as createVanillaPling, createPlingPage } from "@plingjs/vanilla";
import { createPling as createVuePling } from "@plingjs/vue";

const page = createPlingPage();

export const vuePling = createVuePling({ shared: page });
export const reactPling = createReactPling({ shared: page });
export const vanillaPling = createVanillaPling({ shared: page });
```

三个岛如果都用 `draft` / `submit` 这种局部动作名，再各加一个 `namespace` 即可，业务代码不用改：

```ts
export const vuePling = createVuePling({ shared: page, namespace: "vue" });
export const reactPling = createReactPling({ shared: page, namespace: "react" });
export const vanillaPling = createVanillaPling({ shared: page, namespace: "vanilla" });
```

`createPlingPage` 也由 `@plingjs/dom`、`@plingjs/react`、`@plingjs/vue` 重新导出。
页面里只接一种框架时，直接从那个适配器包导入即可。

## 各框架照常挂载

共享运行时不会改变各框架的挂载方式。

### Vue

```ts
const app = createApp(App);
app.use(vuePling.plugin);
app.mount("#app");
```

岛内继续用 `v-tool` / `v-record` / `v-scope`。

### React

```tsx
const root = createRoot(document.querySelector("#react-root")!);

root.render(
  <PlingProvider pling={reactPling}>
    <ApprovalIsland />
  </PlingProvider>,
);
```

岛内继续用 `usePlingTool` / `usePlingRecord` / `usePlingScope`。

### 原生 JS

```ts
const off = vanillaPling.tool(button, {
  id: "publish_notice",
  desc: "发布当前运营通知",
});

// 卸载时
off();
```

框架只要求一件事：**完整动作 id 在整页唯一**。因为三个适配器写的是同一个 registry，任何两个岛
注册相同的完整 id 都会 fail-closed，而不是一个悄悄覆盖另一个。

### 用 `namespace` 复用局部名字

适配器级的 `namespace` 会在注册时自动加前缀，岛内继续写局部 id。前缀覆盖六类页面身份：
动作、记录、区域、状态 key、反馈 id 与指引目标：

```text
岛内声明                       模型看到的完整身份
-------                        -----------------
draft / submit        ───────▶  vue/draft / vue/submit
inbox（区域）          ───────▶  vue/inbox
item-1（记录）         ───────▶  vue/item-1
summary（状态 key）    ───────▶  vue/summary
required（反馈 id）    ───────▶  vue/required
focus（指引目标）      ───────▶  vue/focus
remove@item-1         ───────▶  vue/remove@vue/item-1
highlight: focus      ───────▶  highlight: vue/focus
```

规则：

- 动作、记录、区域、状态 key、反馈 id 与指引目标都会自动加前缀；元素的点击 / 输入处理与业务数据本身不变；
- 已经带 `/` 的 id 视为完整引用，不重复加前缀，因此跨岛步骤可以写 `react/submit`；
- 行内动作按「动作头 + 记录引用」分别补全：`remove@item-1` → `vue/remove@vue/item-1`；
- `v-feedback` 的 id 与 scope 同步补全；反馈去重按 scope 隔离，显式声明优先于同元素 ARIA 自动收集；
- `pling_resume_flow` 保留固定 id，续跑动作仍被执行器接管；
- 复合动作的 `steps[].action` 在注册时固化为完整 id。执行流程的 dock 可能挂在别的岛上，
  不能等执行时再猜前缀；
- `handoff.steps[].highlight` 同样在绑定时固化：`focus` → `vue/focus`，`submit` → `vue/submit`；
- 区域探索动作、父区域与 `resolveScope` 的返回值同样补全；DOM 标记
  `data-pling-scope` / `data-pling-record` 也是完整 id；
- `namespace` 必须是字母或数字开头，只允许字母、数字、`_`、`-`，非法值创建适配器时直接报错。

适配器实例查询会自动补全，页面级 registry 只认完整 id：

```ts
vuePling.registry.get("draft")?.descriptor.id; // "vue/draft"
page.registry.get("draft");                    // undefined
page.registry.get("vue/draft");                // Binding
```

不想用命名空间时，也可以手写稳定的业务前缀。两种方式不要混着猜：一旦某个适配器配了
`namespace`，它注册的局部 id 就都属于那个命名空间。

## 一个问答入口

共享 registry 后，在任意一个适配器上挂 dock 都能看到整页：

```ts
const dock = vanillaPling.dock({
  title: "页面助手",
  quick: ["新增一条待办", "批准差旅报销", "发布运营通知"],
});
```

也可以改用 Vue 或 React 的 `<AgentDock>`。模型只读取 registry 里的动作、记录与区域，
不关心它们由哪个框架声明。

::: tip 一个页面只挂一个入口
多个入口会各自维护会话历史、确认队列和运行状态。需要自定义外观时，换一个入口的 UI，
不要同时挂三个。
:::

模型配置写在创建入口的那个适配器上即可：

```ts
const vanillaPling = createVanillaPling({
  shared: page,
  agent: {
    config: {
      systemPrompt: "按区域动作 id 精确操作，不要猜测未声明控件。",
    },
  },
});
```

## `createPlingPage()` 与 `shared`

### `createPlingPage(options?)`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `registry` | `Registry` | 新建 | 已有页面级注册表时注入 |
| `scopes` | `ScopeControllerOptions` | 浏览器几何判定 | 可见性 / 遮挡判定的注入点，测试与特殊环境用 |

返回 `PlingPage`：

| 成员 | 说明 |
| --- | --- |
| `registry` | 整页唯一的注册表 |
| `scopes` | 整页唯一的区域 / 可见性控制器 |
| `destroy()` | 停观察器、清空活跃区域；幂等 |

### `createPling({ shared })`

三个适配器都接受 `shared: PlingPage`。传了 `shared` 后：

- 适配器不再创建自己的 registry / scopes；
- 不能同时传 `registry` 或 `scopes`，否则立即抛错；
- 适配器销毁只注销自己的声明，不销毁页面级 scopes。

`presence`、`derive`、`agent` 等其余选项仍按适配器各自生效。

## 生命周期

销毁顺序：**先各岛，后页面**。

```ts
dock.destroy();
disposeVanilla();     // 原生声明解绑
reactRoot.unmount();  // React ref 解绑
vue.unmount();        // Vue 指令解绑
vuePling.destroy();
reactPling.destroy();
vanillaPling.destroy();
page.destroy();
```

只卸载一个岛不会影响其他岛：它的动作、记录和区域会消失，其他框架继续提供各自的能力。

## 验证

```bash
pnpm --filter @plingjs/case-060-mixed-framework-page test
pnpm --filter @plingjs/case-060-mixed-framework-page dev -- --host 127.0.0.1 --port 5190 --strictPort

pnpm --filter @plingjs/case-061-mixed-framework-namespaces test
pnpm --filter @plingjs/case-061-mixed-framework-namespaces dev -- --host 127.0.0.1 --port 5191 --strictPort

pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces test
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces dev -- --host 127.0.0.1 --port 5193 --strictPort

pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces test
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces dev -- --host 127.0.0.1 --port 5194 --strictPort
```

打开 <http://127.0.0.1:5190/demo/>，页面下方检查器会实时显示同一份快照。5 项测试覆盖：

1. 三个适配器共享 registry / scopes；
2. 同一个执行器连续操作三个岛；
3. 单岛卸载不影响其他岛；
4. 跨岛 id 冲突 fail-closed；
5. 一个 dock + 脚本模型完成跨岛连续任务。

061 在 <http://127.0.0.1:5191/demo/> 演示三个岛都声明局部 `draft` / `submit`，配置
`namespace: "vue" / "react" / "vanilla"` 后仍能在同一份快照里区分。4 项测试覆盖同名动作复用、
适配器级查询、复合动作固化与一个 dock 跨岛连续操作。

063 在 <http://127.0.0.1:5193/demo/> 再把同名 `inbox` 区域、`item-1` 记录与 `summary` 状态
放进同一页。4 项测试覆盖同名身份复用、DOM 标记、行内动作记录引用与跨岛连续操作。

064 在 <http://127.0.0.1:5194/demo/> 让两个 Vue 岛复用 `required` 反馈、`focus` 指引目标与
`submit` 动作。4 项测试覆盖反馈 id / scope、`v-guide-target`、handoff 高亮与业务隔离。

## 当前边界

- 同一文档内的适配器共用 registry；open Shadow DOM 通过组合树进入同一份世界，
  同源 iframe 通过 `sharePlingPageWithFrame()` **显式**共享 registry；
- 跨域 iframe 不合并，远程会话仍按独立设计处理；
- 命名空间已经覆盖动作、记录、区域、状态 key、反馈 id 与指引目标；
- 各适配器仍各自创建 presence 控制器，尚未合并成页面级视觉调度；
- 页面级共享不会改变框架自身的响应式系统，Vue / React 的生命周期互不接管。

跨标签页 / 跨设备共享的是任务检查点与执行租约，不合并页面运行时：各设备仍用自己的 registry /
executor，DOM 与动作引用不跨上下文传递。接线见[跨上下文续接](/guide/cross-tab-continuity)。
