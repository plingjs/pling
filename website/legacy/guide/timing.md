# 时序与落定（滚动 / 动画）

> 一句话：**页面自己也在动。**取快照之前，框架会等它停下来 —— 你不用写任何等待。

## 它解决什么问题

[期望与等待](/guide/expectations) 管的是「**业务**承诺的结果」：点了添加，接口还没回来。
框架里还有另一半异步，**不是业务承诺的**，而是页面**自己还在动**：

- 平滑滚动要 300–500ms（`scrollIntoView({ behavior: "smooth" })` 当场返回）；
- 弹窗 / 抽屉有展开动画；
- 列表滚起来还有惯性。

而框架对「位置」的判定是**同步**的 —— 可见性就是 `getBoundingClientRect()`，读的是**此刻**的布局。
于是在滚动途中取快照，会连错三件事，而且**都不报错**：

| 你以为 | 滚动途中实际发生 |
| --- | --- |
| 滚过去的那些行现在能操作了 | 它们的动作**进不了快照** —— 模型以为不存在，调用时拿到 `ACTION_NOT_FOUND` |
| 变更证据会说「动作清单变了」 | 说「没有观察到变化」，还反过来告警「点了没用」 |
| `isAvailable()` 说它们在视口里 | 说「不在视口内」 |

## 打开它

**不用打开，装上就生效。**你写的滚动代码可以是任何样子：

```ts
run: (args) => {
  const top = (Number(args.position) - 1) * ROW_H;
  box.scrollTo({ top, behavior: "smooth" });   // ← 没有一行「等滚动结束」
},
```

框架在每步动作之后、取快照之前做**落定**（`settle`），现在是三层：

```
一个宏任务（等 Vue 把 DOM 更新 flush）→ 等「页面停下来」（滚动 / 动画）→ 一帧（等浏览器布局）
```

「页面还在动」是怎么知道的：

- 框架自己发起的滚动（`pling_reveal_*` / `pling_scroll_*` / `scroll` 原语）**先登记再动手** ——
  绕开「第一帧还没开始滚」的竞态；
- **页面自己的代码**发起的滚动、用户手指、惯性滚动，靠一个 `scroll` 监听：
  元素上的 `scroll` 事件**不冒泡**，所以监听装在 window 的**捕获**阶段；每个事件都**续期**，
  安静 120ms 之后才算停。

## 顺手拿到的两件事

- **尊重「减少动态效果」**：用户系统里开了 `prefers-reduced-motion: reduce` 时，
  框架自己发起的滚动用**瞬时**滚动 —— 无障碍本来就该这么做，顺带也省掉这次等待。
- **不会被永不停歇的动画挂死**：「页面在动」的最长等待是 **600ms**（`SETTLE_IDLE_TIMEOUT`），
  到点照常取快照。代价是可能拿到滚动途中的一帧，但**这一步不会被卡住**，
  而且模型下一步还会重新看页面。

## 什么时候还需要自己写

| 情况 | 用什么 |
| --- | --- |
| 滚动 / 动画 / 惯性还没结束 | 什么都不用写（这一页讲的就是它） |
| **不是滚动**的长动画（CSS `transition` / `animation`） | 那类没有独立信号，框架等不到 —— 在那个动作上写 `expect` |
| 业务结果（接口返回、服务端确认） | `expect` / `waitFor`（[期望与等待](/guide/expectations)） |

顺序是固定的，两者不打架：

```
run → observe → 等 expect（业务承诺的结果）→ settle（页面停下来）→ 取 after 快照 → diff
```

## 一个大列表的例子

「把列表滚到第 N 条」不靠框架自动生成的那两个探索动作（`pling_reveal_*` / `pling_scroll_*` 只会「滚一屏」），
业务自己给一条带参数的动作更便宜（一条动作管全部）：

```vue
<div ref="wrap" class="table-wrap" v-scope="{ id: 'orders' }" v-tool="scrollOrders">

<script setup>
const scrollOrders = {
  id: "scroll_orders",
  desc: "滚动订单列表：把第 N 条滚进可视区（1 = 第一条）",
  params: [{ name: "position", label: "滚到第几条，从 1 开始", type: "number" }],
  run: (args) => {
    const box = wrap.value;
    box?.scrollTo({ top: (Number(args.position) - 1) * ROW_H, behavior: "smooth" });
  },
};
</script>
```

之后模型说「滚到下面，审批最后一条」，两步就够：滚动 → 审批。

> 一个容易意外的细节：`v-tool` 写在**带 `v-scope` 的那个元素上**，它自己就属于这个区域
> —— 整个表格滚出**页面**视口时，它也一起收起来。那一刻该用的是 `pling_reveal_orders`
> （「区域整块看不见」和「区域内部还有内容」是两件事）。

## API 参考

`@plingjs/core`：

| 导出 | 说明 |
| --- | --- |
| `beginPending()` | 登记一件「还在动」的事，返回**幂等**的结束函数 |
| `trackPending(promise)` | 登记一个 promise：结束（含失败）之前都算在动 |
| `pendingCount()` | 此刻有几件事在飞（`0` = 静止） |
| `whenIdle(options?)` | 等页面停下；返回 `boolean`（**超时 `false`，不抛异常**）。`{ timeout = 600, interval = 20, confirmTicks = 2 }` |

`@plingjs/vue`：

| 导出 | 说明 |
| --- | --- |
| `scrollWatcher(win)` | 拿这个窗口的滚动观察器（没有窗口 → `null`；同一窗口只有一份） |
| `markScrolling(win)` | 框架自己发起滚动之前调（同步登记 + 续期） |
| `scrollBehavior(win)` | `prefers-reduced-motion` → `"auto"`，否则 `"smooth"` |
| `SCROLL_QUIET_MS` | `120`：多久没有新的滚动事件算「停下了」 |

`@plingjs/agent`：

| 导出 | 说明 |
| --- | --- |
| `defaultSettle()` | 循环默认的落定：宏任务 → `whenIdle` → 一帧 |
| `SETTLE_IDLE_TIMEOUT` | `600` |
| `SETTLE_IDLE_INTERVAL` | `20` |

## 已知限制

- **只认 `scroll` 事件**：CSS 动画 / `transition` 没有独立信号（没接 `animationend` / `transitionend`）；
- **安静期是经验值**：120ms，超长惯性滚动可能被提前判停；
- **超时还不能配**：600ms 是常量；
- **iframe 内的第三方滚动不冒泡**：框架自己发起的跨层滚动会逐层登记，但其它脚本在 iframe 内触发的滚动父窗口看不到；
- **滚动位置不进状态暴露**：模型看不到「滚到第几屏了」（它看到的是「哪些行的动作可见」，通常够了）。

## 什么时候该用它

装上就生效，**没有「该用它」这一说** —— 它是框架的地基，不是开关。

你要做的只有一件：**别自己 `setTimeout` 猜时长**。滚动 / 动画的时序交给 `settle`，
业务结果交给 `expect`。

案例：[`cases/022-vue-order-scroll`](https://github.com/)（42 行订单列表 + 一条「滚到第 N 条」的动作；
演示控制台有一行读数「页面此刻在动吗」，能看见 `settle` 到底在等什么）。
