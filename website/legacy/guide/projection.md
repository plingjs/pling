# 页面投影：Shadow DOM 与 iframe

> 一句话：Shadow DOM 和同源 iframe 里的控件，仍然可以是同一个 Agent 世界的一部分——
> 但跨 document 的边界必须由你**显式**打开。

## 为什么需要

真实页面很少是一棵干净的 DOM 树：

- Web Components、组件库、微前端把界面放进 Shadow DOM；
- 老后台把报表、支付、第三方模块嵌在 iframe 里；
- 同一个页面的 Vue 宿主和 iframe 里的 React 子应用各有一套生命周期。

如果框架不处理这些边界，模型看到的世界会缺口：shadow 里的按钮找不到区域，iframe 里的动作
根本不在快照里，或者坐标全错、永远被判成「不在视口」。

## Shadow DOM：声明不用复制

open Shadow DOM 里的元素仍然属于当前 document，Pling 只把「祖先 / 包含 / 查询 / 命中测试」
改成组合树语义。业务代码不需要搬家：`v-tool` / `v-feedback` / `v-guide-target` 写法完全不变。

```vue
<!-- 宿主：区域声明在 light DOM -->
<section v-scope="{ id: 'review', label: 'Shadow 审核区' }">
  <div ref="host"></div>
</section>
```

```ts
const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });
const shadow = createPling({ shared: page, namespace: "shadow" });

onMounted(() => {
  const root = hostEl.value!.attachShadow({ mode: "open" });
  const mountPoint = document.createElement("div");
  root.append(mountPoint);

  const app = createApp(ReviewForm);
  app.use(shadow.plugin);
  app.mount(mountPoint);
});
```

shadow 内的声明照旧：

```vue
<input v-tool="{ id: 'draft', desc: '填写审核意见' }" />
<button v-tool="{ id: 'submit', desc: '提交审核意见' }">提交</button>
```

最终动作是 `shadow/draft` / `shadow/submit`，区域是宿主上的 `shadow/review`。

### 三条规则

1. **只进入 open shadow root**：`attachShadow({ mode: "open" })` 才可读；
   closed shadow root 由组件自己决定暴露什么。
2. **宿主区域归声明它的适配器**：shadow 内部继承宿主上的 `v-scope`，不要两个适配器
   重复声明同一个宿主。
3. **同名动作加 namespace**：宿主与 shadow 各写一个 `submit` 时，用
   `namespace: "page" / "shadow"` 落成完整 id；否则 registry 会按重复 id 拒绝。

## 同源 iframe：显式共享一份页面运行时

iframe 是另一份 document，不能只修 DOM API。父页面必须点名共享：

```ts
import { createPlingPage, sharePlingPageWithFrame } from "@plingjs/vue";

const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });

onMounted(() => {
  if (frame.value) unshare = sharePlingPageWithFrame(frame.value, page);
});

onBeforeUnmount(() => unshare?.());
```

子页面等父页面共享完成再挂载：

```ts
import { createPling, waitForPlingPageFromParent } from "@plingjs/vue";

const page = await waitForPlingPageFromParent({ timeoutMs: 10_000 });
const framePling = createPling({ shared: page, namespace: "frame" });

const app = createApp(FrameRoot);
app.use(framePling.plugin);
app.mount("#frame-app");
```

子页面里的业务声明仍然只有原来的指令：

```vue
<section v-scope="{ id: 'review', label: '子页面审核区' }">
  <input v-tool="{ id: 'draft', desc: '填写审核意见' }" />
  <button v-tool="{ id: 'submit', desc: '提交审核意见' }">提交</button>
</section>
```

父页面的执行器可以直接调用 `frame/draft` / `frame/submit`；两个 document 共享同一份
registry，但 DOM、生命周期和事件仍各归各的。

## 框架自动补上的部分

| 能力 | Shadow DOM | 同源 iframe |
| --- | --- | --- |
| 区域继承（`v-scope`） | ✅ 组合树祖先 | ✅ 共享 scopes |
| 可见性 / 容器裁剪 | ✅ | ✅ 投影到顶层视口 |
| 遮挡命中测试 | ✅ 进入 open shadow root | ✅ 进入同源 document |
| 滚到目标 | ✅ | ✅ 先滚外层 frame，再滚元素 |
| 存在感高亮 | ✅ | ✅ 按投影矩形绘制 |
| 声明式反馈 | ✅ | ✅ |
| ARIA 自动收集 | ✅ 扫描 open shadow root | 各自 document 内收集 |
| L1 派生 | ✅ | 各自 document 内运行 |

遮挡判定会先把元素矩形投影到**顶层 document** 的视口坐标，再从顶层做命中测试并逐层进入
同源 iframe。这样即使框架代码本身运行在 iframe 的 realm 里，也不会拿父视口坐标去查子
document——页面元素是否被浮层盖住，始终以用户真正看到的画面为准。

::: tip 页面身份
子 iframe 默认不会接管页面身份：用户真正所在的顶层页面优先。即使两个适配器在同一个
window 上下文里测试，registry 也只允许第一个页面跟踪器写入。
确实需要子页面提供身份时，显式传 `page: { ... }`。
:::

## 安全边界

`sharePlingPageWithFrame()` **不是权限隔离**。它把同一份页面运行时交给同源页面，
所以只应共享给你信任的、自己控制的 iframe。

- 跨域 iframe 读不到 `contentDocument`，框架不会合并；
- 不自动扫描页面里的所有 iframe；
- 不读取跨域 DOM，也不绕过同源策略；
- 第三方 Agent 的接入仍应走 [Agent Surface](/reference/surface)，而不是直接拿页面运行时。

跨域子页面应当独立运行自己的 Pling，或通过 `postMessage` / Surface 桥协作。

## 验证

完整案例：

- `cases/065-vue-shadow-dom-projection`：主文档 + open shadow root，两个 Vue app；
- `cases/066-vue-iframe-projection`：父页面 + 同源 iframe，父执行器操作子页面。

```bash
pnpm --filter @plingjs/case-065-vue-shadow-dom-projection dev
pnpm --filter @plingjs/case-066-vue-iframe-projection dev
```

065 的检查器应同时出现 `page/submit` 与 `shadow/submit`；066 应同时出现
`page/submit` 与 `frame/submit`，且父页面执行子动作时只有 iframe 内的列表变化。

## 已知限制

- closed shadow root 不穿透；
- 跨域 iframe 不合并；
- 坐标投影支持平移 / 缩放，不覆盖旋转 / 3D transform；
- iframe 内部由第三方脚本触发的滚动事件不会冒泡到父窗口（框架自己发起的滚动会登记）；
- 每个 document 内的 L1 派生、ARIA 自动收集与 MutationObserver 独立运行。

API 细节见[参考：页面投影](/reference/projection)；设计边界见仓库
`docs/PROJECTION-01.md`。
