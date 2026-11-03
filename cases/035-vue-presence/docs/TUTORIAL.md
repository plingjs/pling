# 目标高亮与存在感

> 目标读者：把 agent 接进自己 Vue 项目的前端工程师。
> 这一版回答一个很朴素的问题：**agent 在动，人怎么知道它在动哪儿？**

---

## 介绍

### 为什么需要「存在感」

假设 agent 点了「删除」按钮。对模型来说这是一次工具调用，对你来说页面只是**少了一行**。
中间发生了什么、点的是哪一行、下一步要动哪里 —— 全靠猜。

复杂页面里这不是体验问题，是**信任问题**：

- 两个都叫「确认」的按钮，agent 点的是哪个？
- 它说要你上传发票，到底点哪里？
- 它连续做了五步，我能跟上吗？

所以框架在每次执行时，把**当前目标元素**轻轻标出来。默认是蓝色光圈，
跟 Pling 的主色 `#2e9df7` 一致；需要更强的引导时换成聚光（压暗其余部分）。

### 设计原则：默认零成本

这是 Pling 的第一原则在目标高亮上的体现 —— **开发者不用记新东西**：

| 你写了什么 | 会发生什么 |
| --- | --- |
| `v-tool`（什么都没加） | 执行时自动高亮目标元素 |
| `handoff`（什么都没加） | 接力期间一直高亮，直到用户完成 |
| `createPling({ presence: false })` | 全部关掉 |
| `createPling({ presence: { effect: "spotlight" } })` | 换画法 |

没有 `v-highlight`，没有 `target: true`，没有额外注册。业务组件一行不改。

### 业务场景

这个案例是完整版 Todo（承接 027），加了一个「上传附件」区：

```text
用户：上传附件
  → 模型调用 upload_attachment
  → 这一步浏览器不允许脚本替用户选文件（安全边界）
  → 框架高亮「上传附件」按钮，等用户自己点、自己选
  → 用户点「我已完成」→ expect 确认附件真的选上了 → 模型继续
```

同样的机制也自动作用在已有的「导出待办 → 输验证码」流程上。

---

## 快速上手

```bash
pnpm install
cp .env.example .env.local       # 填 VITE_AGENT_API_KEY；改完重启 dev server
pnpm --filter @plingjs/case-035-vue-presence dev
```

右下角「Todo 助手」：

1. 输入 `上传附件` —— 看光圈落在上传按钮上，等你自己选文件；
2. 输入 `把已完成的待办都清掉` —— 看它每点一次，目标亮一下；
3. 想关掉：`demo/main.ts` 里 `createPling({ presence: false })`。

### 接入只要两行（和以前一样）

```ts
// demo/main.ts
const pling = createPling();
createApp(App).use(pling.plugin).mount("#app");
```

---

## 详细功能

### 1. 执行时高亮（无需声明）

执行器在真正动手前后各报一次状态：

```text
acting  →  run()  →  idle
```

Vue 适配器把这个通知画成一个跟随目标的框。因为用的是**执行器算好的目标元素**
（和点击 / 填值同一个 `currentTarget()`），光圈的位置永远就是动作真正作用的位置 ——
不会出现「圈了外面的壳、点的是里面的按钮」。

缓存策略：同一个应用只建一个 overlay 节点，挂在 `document.body`，`position: fixed`，
用 `getBoundingClientRect()` 跟随。

### 2. 人工接力时一直亮

`handoff` 期间状态是 `waiting`：

```text
waiting →  等用户完成（可能 5 分钟）  →  idle
```

这一段的实现有两个细节：

- **不挂 `requestAnimationFrame` 循环**：5 分钟 60fps 是白烧电；改成监听滚动 / 改窗口。
- **不套「最短 700ms」**：人在操作时就该一直亮着，直到这一步结束。

### 3. 目标是谁：`currentTarget()`

```vue
<div class="shell" v-tool="{ id: 'save', desc: '保存' }">
  <button>保存</button>
</div>
```

高亮的是内层 `<button>`，因为框架本来就决定「点它」。如果你显式写了 `run`，
高亮的是声明元素本身（那才是你注入行为的宿主）。

### 4. 最短显示时间

动作可能 20ms 就结束了。默认 `minVisibleMs: 700`，保证人眼能看到；
连续动作会复用同一个 overlay，不会闪成一片。

### 5. 不干扰页面

- `pointer-events: none` —— 点不到它；
- `data-pling-ui` —— 自动派生、覆盖率扫描 / 层叠遮挡判定都会跳过；
- `aria-hidden="true"` —— 不读给屏幕阅读器；
- `prefers-reduced-motion` —— 关动画，只留静态轮廓。

### 6. 换画法 / 自定义

```ts
createPling({
  presence: {
    effect: "spotlight",   // ring（默认）| spotlight | none
    minVisibleMs: 900,
    waiting: true,         // 接力时是否也高亮
    render: (el, state) => {
      // 返回自己的节点：箭头、星星、气泡都从这里接
      const tip = document.createElement("div");
      tip.className = "my-tip";
      tip.textContent = state === "waiting" ? "点这里" : "";
      return tip;
    },
  },
});
```

`render` 返回 `null` 时用默认画法。

---

## API 参考

### `createPling({ presence })`

| 值 | 含义 |
| --- | --- |
| 省略 | 默认开启，`ring` 画法 |
| `false` | 完全关闭（不创建任何 DOM） |
| `{ effect: "ring" }` | 光圈（默认） |
| `{ effect: "spotlight" }` | 聚光：压暗其余部分 |
| `{ effect: "none" }` | 关闭（等价 `false`） |

### `PresenceOptions`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `effect` | `"ring" \| "spotlight" \| "none"` | `"ring"` | 画法 |
| `minVisibleMs` | `number` | `700` | 非接力动作至少显示多久 |
| `waiting` | `boolean` | `true` | 接力期间是否高亮 |
| `render` | `(el, state) => HTMLElement \| null` | — | 完全自定义内容 |

### `Binding.presence`（适配器作者用）

```ts
presence?(state: "acting" | "waiting" | "idle"): void;
```

`@plingjs/core` 只负责在正确的时机调用它；React / 原生适配器实现同一个回调即可复用整套语义。

---

## 已知限制

- **iframe / Shadow DOM**：overlay 挂在主文档 `body`，跨文档坐标目前不换算。
- **transform 祖先**：`position: fixed` 在带 `transform` / `filter` 的祖先里会改参照系，
  这类布局下光圈可能偏移（浏览器行为，不是框架能修的）。
- **多标签页 / 多窗口**：每个页面实例各自持有 overlay，互不影响。
- **当前边界**：单独的 `presence` 控制器只高亮一个目标；多步引导由 `handoff.steps` 在人工接力流程中编排。
  箭头、粒子等内置画法与贴在目标旁边的说明气泡不在当前 API 内。
