# 同源 iframe 页面投影

## 1. 介绍

iframe 是另一份 document，也常常是另一套 Vue 应用。Pling 不跨域抓取页面，也不把
iframe 内部元素当成主文档 DOM；它做的是**显式共享同一个页面运行时**，并把两边的
几何位置投影到同一个视口。

边界：

- ✅ 同源、显式调用共享函数；
- ✅ 父页面执行器操作 iframe 内已声明动作；
- ✅ 多层同源 iframe 的矩形 / 命中 / 滚动换算；
- ❌ 跨域自动注入、自动发现页面动作、读取跨域 DOM。

## 2. 快速上手

父页面：

```ts
const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });

onMounted(() => {
  if (frame.value) unshare = sharePlingPageWithFrame(frame.value, page);
});
```

子页面：

```ts
const page = await waitForPlingPageFromParent();
const framePling = createPling({ shared: page, namespace: "frame" });

const app = createApp(FrameRoot);
app.use(framePling.plugin);
app.mount("#frame-app");
```

业务声明完全不变：

```vue
<section v-scope="{ id: 'review', label: '子页面审核区' }">
  <input v-tool="{ id: 'draft', desc: '填写审核意见' }" />
  <button v-tool="{ id: 'submit', desc: '提交审核意见' }">提交</button>
</section>
```

## 3. 底层原理

### 3.1 运行时共享

`sharePlingPageWithFrame()` 只接受调用者点名的 iframe，把 `PlingPage` 写到该窗口的
私有 Symbol 属性，并发出一次 `pling:page-shared` 事件。`load` 后重新写入，避免导航丢失。

`waitForPlingPageFromParent()` 先查已有属性，再等事件；因此父页面早共享、晚共享都可以。

### 3.2 坐标投影

子元素 `getBoundingClientRect()` 的坐标是 iframe 内部坐标。框架用：

```text
frameViewportBox(frame) → 边框 / padding / scale
projectRectToTop(element) → 逐层换算到最外层视口
pointInFrame(frame, x, y) → 父视口坐标反算到 iframe 内容坐标
```

可见性、遮挡命中与存在感都使用投影后的位置。

### 3.3 命中测试

`document.elementFromPoint()` 在父页面只会返回 `<iframe>`。框架会进入同源
`contentDocument` 继续命中，直到拿到真正的内部元素；closed / 跨域边界则停在宿主。

### 3.4 生命周期

`sharePlingPageWithFrame()` 立即写入一次，并监听 iframe 的 `load`。子页面导航后仍然拿到
同一个 `PlingPage`。返回的清理函数会移除监听，并且只在窗口属性仍指向该页面时删除它，
不会误删后来安装的运行时。

子页面使用 `waitForPlingPageFromParent()`，因为子页面脚本通常早于 iframe 的 `load` 执行。
函数先读取已有属性，再等待 `pling:page-shared` 事件；默认超时 5000ms。若两边都是独立页面，
不应共享内存对象，而应通过 Surface 或 postMessage 建立显式边界。

## 4. API 参考

```ts
sharePlingPageWithFrame(frame: HTMLIFrameElement, page: PlingPage): () => void
plingPageFromParent(win?: Window): PlingPage | undefined
waitForPlingPageFromParent(options?: {
  window?: Window;
  timeoutMs?: number;
}): Promise<PlingPage>
```

`sharePlingPageWithFrame()` 只接受调用者点名的 frame。跨域时浏览器拒绝访问
`contentWindow`，函数安静跳过。`timeoutMs: 0` 表示持续等待；其他情况超时后拒绝 Promise，
错误信息会提示检查同源关系与共享调用。

几何投影由 `@plingjs/dom` 提供：

```ts
projectRectToTop(element: Element): ViewportRect
projectPointToTop(element: Element, x: number, y: number): { x: number; y: number }
pointInFrame(frame: Element, x: number, y: number): { x: number; y: number } | null
```

`pointInFrame()` 在点落于内容区外时返回 `null`。适配器应使用这些函数，而不是自己累加
`offsetTop` 或读取 `clientLeft`；边框、padding 与 CSS 缩放都由同一套换算处理。

## 5. 失败模式

| 现象 | 原因 | 检查 |
| --- | --- | --- |
| 子页面一直等不到运行时 | iframe 跨域，或父页面没有调用共享函数 | 检查同源关系与 `sharePlingPageWithFrame()` |
| 父页面能点击，但子页面动作没有出现 | 子页面没有以 `shared: page` 创建适配器 | 检查两个适配器是否指向同一个 `PlingPage` |
| 两层页面出现同名动作 | 没有配置不同的 `namespace` | 给父页面与子页面分别命名 |
| 动作在视觉上可见，却被判定不可用 | 坐标仍是 iframe 内部坐标 | 确认可见性路径使用投影后的矩形 |
| 页面身份显示成 `frame.html` | 子页面抢先写入了页面跟踪器 | 保持子页面不接管身份，或显式传入业务页面身份 |

## 6. 验证

```bash
pnpm --filter @plingjs/case-066-vue-iframe-projection dev
```

打开 `http://127.0.0.1:5286/demo/`：

1. 检查器动作列表同时有 `page/submit` 与 `frame/submit`；
2. 点「填子页面输入」再「提交子页面」，右侧 iframe 列表出现文字，左侧不受影响；
3. 直接点 iframe 内「提交」但不填，检查器出现 `frame/required`，scope 为 `frame/review`；
4. 把 iframe 滚出视口时，本区动作应按可见性规则收回（浏览器手测）。

检查器的「页面身份」应显示父页面的标题 / 路径，而不是 `frame.html`。子页面默认不接管
页面身份；同一份 registry 只允许第一个页面跟踪器写入，子页面销毁时也不会清空父页面身份。

自动化测试覆盖四个行为：父子动作进入同一快照、父执行器填写并提交子表单、反馈保持子岛区域、
子页面不覆盖父页面身份。

```bash
pnpm --filter @plingjs/case-066-vue-iframe-projection test
pnpm --filter @plingjs/case-066-vue-iframe-projection typecheck
pnpm --filter @plingjs/case-066-vue-iframe-projection build
```

## 7. 已知限制

- iframe 必须同源，且由父页面显式调用共享函数；
- CSS 旋转 / 3D transform 的坐标投影未覆盖，当前支持平移 / 缩放；
- 跨域页面需要独立运行时，未来通过 Surface / postMessage 桥协作；
- iframe 的 `MutationObserver` 与自动派生仍只在各自 document 内工作；
- 子页面默认不接管页面身份；确实需要时显式传 `page: { ... }`。
