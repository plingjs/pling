# Shadow DOM 页面投影

## 1. 介绍

Shadow DOM 经常出现在 Web Components、组件库和微前端边界里。它隔离样式和事件重定向，
但也会让 `closest()`、`querySelectorAll()`、`contains()` 停在 shadow root 上。

Pling 不要求业务为了兼容框架而放弃 shadow root。做法是：

1. 每个适配器仍然只在 `packages/` 提供的 DOM 能力上运行；
2. 框架用**组合树**（composed tree）补上祖先、包含、查询顺序和命中测试；
3. 两侧适配器通过 `createPlingPage()` 共享 registry；
4. 各自声明一个 `namespace`，同名业务真的可以共存。

## 2. 快速上手

宿主在 light DOM 声明区域：

```vue
<section v-scope="{ id: 'review', label: 'Shadow 审核区' }">
  <div ref="host"></div>
</section>
```

在 `onMounted` 里挂 shadow root 和独立 Vue 应用：

```ts
const root = host.value.attachShadow({ mode: "open" });
const mountPoint = document.createElement("div");
root.append(mountPoint);

const app = createApp(ReviewForm);
app.use(shadowPling.plugin);
app.mount(mountPoint);
```

两个适配器这样接线：

```ts
const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });
const shadow = createPling({ shared: page, namespace: "shadow" });
```

shadow 里的控件照常写：

```vue
<input v-tool="{ id: 'draft', desc: '填写审核意见' }" v-guide-target="'focus'" />
<button v-tool="{ id: 'submit', desc: '提交审核意见' }">提交</button>
```

它最终会落成：

```text
shadow/draft   scope: shadow/review
shadow/submit  scope: shadow/review
shadow/focus   guide target
```

## 3. 详细功能

### 3.1 区域继承

`nearestScope()` 使用组合树祖先遍历。当元素的普通 DOM 父链走到 `ShadowRoot` 时，
下一跳是宿主元素；因此宿主上的 `data-pling-scope` 仍然能被找到。

### 3.2 可见性与遮挡

Shadow 里的元素仍属于当前 document，`getBoundingClientRect()` 返回的是视口坐标，
所以现有的几何判定可以直接使用。命中测试会逐层进入打开的 shadow root；
如果命中的是 shadow 宿主，也不会把目标误判成自己盖住自己。

closed shadow root 不会强行穿透：框架读不到内部元素，就不会假装它存在。

### 3.3 反馈与阅读顺序

`v-feedback`、ARIA 自动收集、`v-record` 的 DOM 顺序读取都会进入打开 shadow root。
同一段文案在宿主和 shadow 内出现时，仍按完整 id 与 scope 分开。

### 3.4 执行

动作绑定保存的是元素引用，不依赖选择器。执行器填值、点击时会使用元素所属窗口的
事件构造器；shadow root 内的按钮不需要再写一层代理。

## 4. API 参考

- `createPlingPage(options?)`：建立共享 registry 与作用域控制器。
- `createPling({ shared, namespace })`：为每个岛声明完整身份。
- `v-scope`：区域声明；宿主上的区域可以被子 shadow root 继承。
- `v-tool` / `v-feedback` / `v-guide-target` / `v-record`：在 shadow root 内语法不变。
- `@plingjs/dom` 导出的 `closestComposed` / `containsComposed` / `queryAllComposed` /
  `elementFromPointComposed`：可复用的组合树原语。

## 5. 如何验证

启动：

```bash
pnpm --filter @plingjs/case-065-vue-shadow-dom-projection dev
```

打开演示页后：

1. 右侧「宿主区域」下方应该出现 shadow 里的审核表单；
2. 点「提交 Shadow」但不填内容，检查器应出现 `shadow/required`，scope 为 `shadow/review`；
3. 点「填 Shadow 输入」再「提交 Shadow」，右侧列表出现文字，左侧列表不变；
4. 检查器动作列表应同时看到 `page/submit` 与 `shadow/submit`，但看不到裸 `submit`。

## 6. 已知限制

- 只处理打开的 shadow root；closed shadow root 必须由组件自己暴露动作。
- 当前案例覆盖同文档内的 Shadow DOM；同源 iframe 的坐标投影见 066。
- 同一适配器内部仍需保证局部 id 唯一；重复岛用 `namespace` 区分。
