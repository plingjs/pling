# 页面投影：Shadow DOM 与同源 iframe

> 状态：M4.10 已落地（案例 065 / 066）。
> 目标：让「同一个页面世界」跨过 Shadow DOM 与同源 iframe 的 document 边界，
> 同时不把框架变成爬虫、不替业务打开它没有显式暴露的边界。

## 1. 问题

浏览器有三套容易混淆的「边界」：

| 边界 | 元素还在同一个 document 吗 | 普通 DOM API 会停在哪 | Pling 的处理 |
| --- | --- | --- | --- |
| open Shadow DOM | 是 | `closest` / `contains` / `querySelectorAll` 停在 shadow root | 用组合树补上祖先、包含、查询与命中测试 |
| closed Shadow DOM | 是 | 读不到 shadow root | 不穿透；由组件自己暴露动作 |
| 同源 iframe | 否，是另一份 document | 所有 DOM API 都不跨 document | 显式共享运行时 + 坐标投影 |
| 跨域 iframe | 否，且不可读 | `contentDocument` 为 `null` / 抛异常 | 不合并；走 Surface / postMessage 桥 |

如果框架只修其中一半，会出现很隐蔽的错误：

- shadow 里的按钮看不到宿主上的 `v-scope`，于是区域裁剪把它当成「无区域」；
- `elementFromPoint()` 只返回 shadow 宿主，于是按钮被误判为「被自己盖住」；
- iframe 里的元素矩形是 iframe 内部坐标，父页面拿它和顶层视口比较，永远不在视口里；
- 子页面自己的 page tracker 把父页面的身份覆盖成 `/frame.html`。

## 2. Shadow DOM：只补组合树，不复制声明

Shadow DOM 的元素仍然属于当前 document。框架不需要第二份 registry，也不需要
「把动作复制到宿主上」；只需要把四件事改成组合树语义：

1. **祖先**：`closestComposed()` 在 `ShadowRoot` 处跳到 `host`；
2. **包含**：`containsComposed()` 用同一套父链判断；
3. **查询顺序**：`queryAllComposed()` 递归进入 open shadow root，顺序稳定；
4. **命中测试**：`elementFromPointComposed()` 逐层进入 open shadow root，直到拿到真实内部元素。

适配器随之统一：

- `nearestScope()` / `closestComposed()` 让 shadow 内的动作继承宿主区域；
- 可见性、遮挡、反馈、记录顺序、覆盖率扫描都使用组合树查询；
- 执行仍然使用元素引用与元素所属窗口的事件构造器，不依赖选择器。

### 2.1 区域归属

区域身份由「声明该宿主的适配器」拥有。案例 065 里宿主 section 属于 `shadow/review`，
shadow 内的输入与按钮继承它，最终动作是 `shadow/draft` / `shadow/submit`。

这条规则解决一个容易含糊的问题：宿主既在 light DOM 里，又在 shadow 的祖先链上。
如果两个适配器都想声明它，registry 会出现两个来源相同的区域。约定是：

> **宿主元素由声明它的适配器负责；shadow 内部只继承，不重复声明宿主。**

### 2.2 不支持的 Shadow 形态

- **closed shadow root**：浏览器不提供 `element.shadowRoot`，框架不会也不能穿透。
  需要让组件通过公开方法或普通 DOM 代理暴露动作。
- **不在组合树里的节点**：`slot` 的 assigned nodes 仍按实际渲染位置处理，
  但不会遍历未被分配的 shadow 子树。
- **多个 shadow root 的阅读顺序**：按「当前根 → 宿主在 DOM 中的顺序」稳定输出，
  不保证等于视觉上的绝对 z-order。

## 3. iframe：显式共享运行时

iframe 没有「同一个 document」这个前提，因此不能像 Shadow DOM 一样只修 DOM API。
框架的做法是**显式共享一个内存中的 `PlingPage`**：

```ts
// 父页面
const page = createPlingPage();
unshare = sharePlingPageWithFrame(frame, page);

// 子页面（同源）
const page = await waitForPlingPageFromParent();
const pling = createPling({ shared: page, namespace: "frame" });
```

共享的内容只有 `registry` 与 `scopes`。两个 document 仍然各自：

- 挂载自己的 Vue / React / Vanilla 应用；
- 声明自己的动作、记录、区域、反馈；
- 运行自己的 `MutationObserver` 与 L1 派生。

### 3.1 为什么必须显式

自动扫描 `document.querySelectorAll("iframe")` 会在三个地方出错：

1. 跨域 iframe 读不到，静默跳过会让模型以为页面只有一半能力；
2. 第三方嵌入（广告、支付、客服）不该被主页面接管；
3. 共享的是内存对象，不是安全边界；默认自动共享等于把内部动作暴露给任何同源子页面。

因此 `sharePlingPageWithFrame()` 只接受调用者点名的那一个 frame。跨域访问
`contentWindow` 会安静失败，不写入任何东西；子页面等不到共享会超时并给出明确错误。

### 3.2 坐标投影

子元素 `getBoundingClientRect()` 返回 iframe 内部视口坐标。框架逐层换算：

```text
frameViewportBox(frame)
  → 边框 / padding / CSS transform 缩放
projectRectToDocument(element, targetDocument)
  → 元素矩形逐层换到父 document
projectPointToDocument / pointInFrame
  → 命中测试坐标的双向换算
```

可见性、容器裁剪、遮挡命中、存在感高亮都使用投影后的坐标。当前支持平移与缩放，
**不支持旋转 / 3D transform**：这种布局下矩形投影不再是一个轴对齐盒。

### 3.3 滚动

`scrollElementIntoView()` 会先逐层滚动外层 iframe，再滚动元素自身。每一层动手前都
调用 `markScrolling()`，让 `settle` 知道页面还在动。

边界：iframe 内部的滚动事件不会冒泡到父窗口。框架自己发起的跨层滚动会登记；
用户或第三方脚本在 iframe 内发起的滚动，父页面的通用 scroll watcher 看不到。

### 3.4 页面身份

父子页面共享 registry 时，页面身份只能有一个。规则分两层：

1. **嵌套窗口默认不接管**：`createPling({ shared })` 在 iframe 里默认关闭 page tracker；
   用户所在的是顶层页面，子页面的 `/frame.html` 不该覆盖它。
2. **共享页面先写者拥有**：即使两个适配器跑在同一个 window 上下文（测试、特殊宿主），
   也只有第一个页面跟踪器能写入；所有权锚定在命名空间投影之前的 base registry，
   所以 `page/*` 与 `frame/*` 不会各自拥有一份页面身份。子适配器销毁时不会清空父页面的身份。

确实要由子页面提供身份时，显式传 `page: { ... }`。这是 opt-in，不是默认。

### 3.5 反馈与存在感

- 子页面声明的反馈进入同一份快照，`scope` 仍是 `frame/review`；
- ARIA 自动收集按各自的 document 运行（框架不会跨 document 扫描 `role=alert`）；
- 存在感 overlay 挂在外层 document，按投影后的矩形绘制；
- 建议子页面继续使用 `namespace`，否则父子同名的 `submit` 会撞 id。

## 4. API 面

`@plingjs/dom` 新增两组纯函数，并经由三个适配器再导出：

### 组合树

| 导出 | 作用 |
| --- | --- |
| `composedParent(node)` | 跨 ShadowRoot 的父节点 |
| `composedElementParent(element)` | 跳过分隔节点的元素祖先 |
| `closestComposed(element, selector)` | 组合树版 `closest()` |
| `containsComposed(ancestor, node)` | 组合树版 `contains()` |
| `queryAllComposed(root, selector)` | 递归进入 open shadow root 的查询 |
| `elementFromPointComposed(doc, x, y)` | 逐层进入 open shadow / 同源 iframe 的命中测试 |

### iframe 投影

| 导出 | 作用 |
| --- | --- |
| `sharePlingPageWithFrame(frame, page)` | 把页面运行时显式共享给指定 iframe；返回清理函数 |
| `plingPageFromParent(win?)` | 读取父页面共享的运行时 |
| `waitForPlingPageFromParent({ timeoutMs })` | 等父页面共享；超时给出可行动错误 |
| `frameViewportBox(frame)` | iframe 内容区在父视口的盒子与缩放 |
| `projectRectToDocument(element, doc)` / `projectRectToTop(element)` | 元素矩形逐层投影 |
| `projectPointToDocument(element, x, y, doc)` / `projectPointToTop(element, x, y)` | 点坐标投影 |
| `pointInFrame(frame, x, y)` | 顶层坐标反算到 iframe 内容坐标 |
| `containsProjected(ancestor, node)` | 跨 shadow / iframe 的几何包含 |
| `frameChainOf(element)` / `topDocumentOf(element)` | iframe 链与顶层 document |

## 5. 验收

- `@plingjs/dom`：组合树、投影、iframe 共享与滚动测试；
- `cases/065-vue-shadow-dom-projection`：两个 Vue app、同一 registry、同名动作隔离、
  shadow 内反馈与指引目标；
- `cases/066-vue-iframe-projection`：父子动作共存、父执行器操作 iframe、iframe 反馈、
  页面身份不被覆盖；
- `pnpm check`：框架 / 业务边界；
- `pnpm typecheck` / `pnpm test`：三个适配器与案例的完整回归。

## 6. 非目标

- 不自动扫描 iframe、不自动发现第三方页面动作；
- 不读取跨域 document、不绕过同源策略；
- 不把 `sharePlingPageWithFrame()` 当作沙箱或权限隔离；
- 不为 closed shadow root 提供 DOM 兜底；
- 不覆盖旋转 / 3D transform 的坐标投影；
- 不在本轮处理跨标签页 / 跨设备会话（那是 M4 的下一道独立设计题）。

## 7. 下一步

页面内的边界已经闭合。下一步是**跨标签页 / 跨设备会话**：它不是再合并一份 DOM，
而是同一任务在另一个上下文里恢复「目标 + 历史 + 页面身份」，并继续受确认闸门约束。
这条线要和 MPA continuity 的检查点、Surface 的会话身份分开设计，不能把三者混成一个协议。
设计基线见 `docs/CONTINUITY-02.md`。
