# 页面投影 API（Shadow DOM / iframe）

页面投影的运行时入口由三个适配器再导出；底层组合树与坐标函数来自 `@plingjs/dom`。

```ts
import {
  createPlingPage,
  sharePlingPageWithFrame,
  plingPageFromParent,
  waitForPlingPageFromParent,
} from "@plingjs/vue"; // 或 @plingjs/react / @plingjs/vanilla
```

## `createPlingPage(options?)`

建一份可被多个适配器（以及同源 iframe）共享的页面运行时。

| 选项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `registry` | `Registry` | 新建 | 页面级注册表；一般不用传 |
| `scopes` | `ScopeControllerOptions` | 默认控制器 | 可见性 / 区域注入点；测试与特殊渲染环境用 |

返回 `PlingPage`：

| 字段 / 方法 | 说明 |
| --- | --- |
| `registry` | 共享的动作、记录、区域、状态、反馈 |
| `scopes` | 共享的可见性与区域控制器 |
| `destroy()` | 停掉页面级观察器；各适配器应先销毁自己的声明 |

```ts
const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });
const child = createPling({ shared: page, namespace: "child" });
```

## `sharePlingPageWithFrame(frame, page)`

把一个 `PlingPage` 显式共享给**指定的同源 iframe**。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `frame` | `HTMLIFrameElement` | 要点名共享的 iframe |
| `page` | `PlingPage` | 父页面的运行时 |

返回清理函数：

```ts
const unshare = sharePlingPageWithFrame(frame, page);
// 卸载时
unshare();
```

行为：

- 立即写入一次，并在 iframe `load` 后重新写入；
- 只写调用者点名的 frame，不扫描其它 iframe；
- 跨域 / 已卸载窗口安静失败，不抛异常；
- 清理函数只在属性仍指向同一个 page 时删除它。

安全边界：它共享的是内存对象，**不是权限隔离**。只对受信的同源页面使用。

## `plingPageFromParent(win?)`

同步读取父页面显式共享的运行时。

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `win` | `Window` | 当前 `window` | 要检查的窗口 |

返回 `PlingPage | undefined`。非 iframe、跨域、未共享或已清理时返回 `undefined`。

## `waitForPlingPageFromParent(options?)`

等待父页面共享运行时。子页面脚本通常早于 iframe `load` 执行，所以推荐用这个而不是只读一次。

| 选项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `window` | `Window` | 当前 `window` | 要监听的子窗口 |
| `timeoutMs` | `number` | `5000` | 超时；传 `0` 表示一直等 |

返回 `Promise<PlingPage>`。超时 reject，错误信息会提示检查同源与 `sharePlingPageWithFrame()`。

```ts
const page = await waitForPlingPageFromParent({ timeoutMs: 10_000 });
const pling = createPling({ shared: page, namespace: "frame" });
```

## 页面身份

`createPling({ shared })` 在**嵌套窗口**里默认不启动 page tracker：顶层页面拥有身份。
同一个共享页面也只允许第一个页面跟踪器写入（身份所有权锚定在命名空间投影之前的 registry），
后加入的适配器不会覆盖，销毁时也不会清空。

需要子页面提供身份时显式打开：

```ts
createPling({
  shared: page,
  namespace: "frame",
  page: { title: () => "子页面标题" },
});
```

## 组合树函数（`@plingjs/dom`）

### `composedParent(node)`

返回跨 ShadowRoot 的父节点：普通 `parentNode` 优先，没有时返回 shadow host。

### `composedElementParent(element)`

同 `composedParent()`，但跳过 `ShadowRoot` / `Document` 等非元素节点。

### `closestComposed(element, selector)`

组合树版 `closest()`。shadow 内元素可以匹配到宿主上的祖先。

### `containsComposed(ancestor, node)`

组合树版 `contains()`，包含自身；只跨 ShadowRoot，不跨 iframe document。

### `queryAllComposed(root, selector)`

按稳定 DOM 顺序收集匹配元素，并递归进入 open shadow root。

- 先当前根，再按宿主出现顺序进入各自的 shadow root；
- closed shadow root 不在结果里；
- 不跨 iframe。

### `elementFromPointComposed(doc, x, y)`

从指定 document 的视口坐标做命中测试：

- 逐层进入 open shadow root；
- 命中 `<iframe>` 时进入同源 `contentDocument` 继续找；
- 跨域或 closed 边界停在宿主。

返回 `Element | null`。没有 `elementFromPoint` 的环境返回 `null`。

## 坐标投影（`@plingjs/dom`）

### `frameViewportBox(frame)`

返回 iframe 内容区在父视口中的盒子：

```ts
interface FrameViewportBox {
  left: number; top: number; right: number; bottom: number;
  width: number; height: number;
  scaleX: number; scaleY: number;
}
```

会扣除边框 / padding，并读取 CSS transform 的缩放。旋转 / 3D transform 未覆盖。

### `projectRectToDocument(element, targetDocument)`

把元素在自身 document 中的矩形，逐层换算到目标 document 的视口坐标。

### `projectRectToTop(element)`

`projectRectToDocument(element, topDocumentOf(element))` 的简写。

### `projectPointToDocument(element, x, y, targetDocument)` / `projectPointToTop(element, x, y)`

点坐标的逐层换算。

### `pointInFrame(frame, x, y)`

把顶层视口坐标反算成 iframe 内容坐标；点在内容区外返回 `null`：

```ts
const point = pointInFrame(frame, topX, topY);
if (point) elementFromPointComposed(frame.contentDocument!, point.x, point.y);
```

### `containsProjected(ancestor, node)`

跨 ShadowRoot 与同源 iframe 的包含关系，仅用于几何 / 层叠判定。

### `frameChainOf(element)` / `topDocumentOf(element)`

返回元素所在的 iframe 链（最外层到最内层）与顶层 document。

## 滚动

`scrollElementIntoView(element)` 会：

1. 从最外层到最内层逐层 `scrollIntoView()` 外层 iframe；
2. 滚动元素自身；
3. 每层动手前调用 `markScrolling()`，让 `settle` 知道页面还在动。

iframe 内部由其它脚本触发的滚动事件不会冒泡到父窗口；框架自己发起的跨层滚动会登记。

## 限制

| 边界 | 行为 |
| --- | --- |
| open shadow root | 自动进入 |
| closed shadow root | 不穿透，组件需自己暴露 |
| 同源 iframe + 显式共享 | 合并 registry，投影坐标 |
| 跨域 iframe | 不读取、不合并 |
| CSS 旋转 / 3D transform | 不覆盖 |
| 第三方脚本在 iframe 内滚动 | 父窗口 watcher 看不到 |
| 每个 document 的 L1 派生 / ARIA 收集 | 各自独立运行 |

## 相关案例

- `cases/065-vue-shadow-dom-projection`
- `cases/066-vue-iframe-projection`

指南：[页面投影](/guide/projection)。
