# 时序与落定：滚动和动画后的页面状态

> 目标读者：正在把 Pling 接到**有滚动、有动画**的真实页面上的人。
> 前置：案例 021（`expect` / `waitFor` —— 同一个「异步」家族的另一半）、主教程 [`docs/GUIDE.md`](../../../docs/GUIDE.md) §3.9、
> 设计文档 [`docs/PERCEPTION-01.md`](../../../docs/PERCEPTION-01.md) §17.1 与 §20。

## 介绍

### 到 021 为止，还有一半的「异步」没人管

021 解决的是**动作自己**的异步：点了要等接口回来，所以给它一个 `expect`，框架等它成立再下结论。

但页面还会**自己动**：平滑滚动要 300–500ms，弹窗有动画，列表滚起来还有惯性。
而框架对「位置」的判定是**同步**的 —— 一句话就说完了：

```
可见性 = getBoundingClientRect()  ← 同步读，读的是**此刻**的布局
```

于是「滚动 → 取快照」如果发生在滚动途中，三个连锁误判一起出现（**都不报错**）：

| 谁 | 误判成什么 |
| --- | --- |
| 动作清单 | 那一行的动作**进不了 `actions`** —— 模型以为它不存在（超出视口时仍保留可引用的 record；滚不动时返回 `ACTION_UNAVAILABLE`） |
| `isAvailable()` | 说「不在视口内」（明明马上就到） |
| 变更证据 | 说「没有观察到变化」，还反过来告警「点了没用」 |

**为什么前面的测试没抓到**：`auto-scope.test.ts` 是手动调 `containerObserver(...).sync(...)` 给结果的，
绕过了时序；案例里的业务层又全是同步的 —— 页面根本不会「动」，自然量不出这个问题。

### 这一版给出的东西

框架侧两层（都不在业务代码里）：

1. `@plingjs/core` 的 **`pending.ts`**：一本「页面还在动吗」的账（`beginPending()` / `whenIdle()`）；
2. `@plingjs/vue` 的 **`scroll.ts`**：一个滚动观察器 —— 谁触发的滚动都算（包括**页面自己的代码**发起的）；
   框架自己发起滚动时（`pling_reveal_*` / `pling_scroll_*` / `scroll` 原语）还会**先登记再动手**，绕开「第一帧还没开始滚」的竞态。

然后 `settle` 从「一个宏任务 + 一帧」升级成：

```
一个宏任务（等 Vue 把 DOM 更新落地） → 等「页面停下来」 → 一帧（等浏览器布局）
```

业务侧只有**一处声明**（`src/components/OrderAdmin.vue`）：给表格容器加一条「滚到第 N 条」的动作。

```diff
-<div ref="wrap" class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }">
+<div ref="wrap" class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }" v-tool="scrollOrders">
```

```ts
const scrollOrders = {
  id: "scroll_orders",
  desc: "滚动订单列表：把第 N 条滚进可视区（列表是行结构，1 = 第一条）",
  params: [{ name: "position", label: "滚到第几条，从 1 开始（超出范围会夹到两头）", type: "number" }],
  run: (args) => {
    const top = (Number(args.position) - 1) * ROW_H;
    box.scrollTo({ top, behavior: "smooth" });   // ← 就这一行，没有任何「等滚动结束」
  },
};
```

**要点：业务这 5 行里没有一行「等」。** 平滑滚动是异步的，等的是框架的 `settle` —— 这就是这一版要证的事。

## 快速上手

```bash
pnpm --filter @plingjs/case-022-vue-order-scroll dev    # http://localhost:5173/demo/
```

1. 点右下角浮窗里那条任务 **「滚到下面，审批最后一条」**（一句话，两步：滚动 + 审批）。
2. 盯右上角演示控制台的两行读数：
   - **页面此刻在动吗** —— 滚动期间是「在动 —— 此刻取快照 = 滚动途中」，安静下来才变回「静止 —— 此刻取快照 = 终态」；
   - **快照里的行内动作覆盖** —— 滚完之后从「第 1–12 条」跳到「第 19–30 条」。
3. 点开浮窗的 **「最近操作」**：`scroll_orders` 那一步的回执里带一句
   `变更：新增 12 个动作（approve@order:SO-1013 / …）；12 个动作不可用 / 消失（approve@order:SO-1042 / …）`
   —— **滚进来的行、滚出去的行，都说得出是哪些**。
4. 想肉眼体会那三个误判：测试里有成对的对照（见「怎么验的」）。顺手也能验证一个反直觉的结论 ——
   把 `scrollOrders.run` 里的 `behavior: "smooth"` 换成 `"auto"`（瞬时滚动），坑**立刻消失**：
   瞬时滚动是同步生效的，没有「滚动途中」这一帧。**「平滑」才是异步**，这正是问题的来源。

## 详细功能

### 1. `settle` 升级了什么（三层，各自的理由）

```ts
// packages/agent/src/loop.ts
export async function defaultSettle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));          // ① 等 Vue 把 DOM 更新 flush 掉
  await whenIdle({ timeout: SETTLE_IDLE_TIMEOUT, confirmTicks: 2 }); // ② 等页面自己停下来
  if (raf) await new Promise((resolve) => raf(() => resolve()));    // ③ 等浏览器做一次布局
}
```

| 层 | 为什么不能省 |
| --- | --- |
| ① 宏任务 | Vue 的更新在微任务里 flush；不等它，DOM 还是旧的 |
| ② 等「停」 | 滚动 / 动画是**下一帧之后**才发生的，而几何判定读的是此刻 —— 不等就是在滚动途中量位置 |
| ③ 一帧 | 几何判定读的是布局结果，得给浏览器一次机会算出来 |

### 2. 「页面还在动」是怎么被知道的

两个来源，**同一个计数**（`@plingjs/core` 的 `pendingCount()`）：

| 来源 | 谁登记 | 覆盖什么 |
| --- | --- | --- |
| 框架自己发起滚动 | `markScrolling(win)` —— 在滚**之前**同步登记 | `pling_reveal_*` / `pling_scroll_*` / `scroll` 原语：绕开「第一帧还没开始滚」的竞态 |
| 页面**自己**滚 | `scroll` 事件监听（capture） | 业务代码里的 `scrollTo` / `scrollIntoView` / 用户手指 / 惯性滚动 |

滚动观察器（`packages/vue/src/scroll.ts`）的规则：**每来一个 scroll 事件就续期，安静 120ms 后注销**。

- 用 **capture** 监听：元素上的 `scroll` 事件**不冒泡**，只有捕获阶段会经过 window；
- 续期是**续期**，不是「120ms 一到就判停」—— 惯性滚动期间事件是连续的；
- 计数是**幂等**的（`beginPending()` 返回的结束函数调两次也只减一次）：写起来就是「先结束上一段，再开始新一段」。

### 3. 为什么业务要自己给一条滚动动作

框架已经会给每个 `v-scope` 容器生成两个探索动作：

| 动作 | 干什么 |
| --- | --- |
| `pling_reveal_orders` | 容器不在**页面**视口里 → 把页面滚过去 |
| `pling_scroll_orders` | 容器里还有没展示的条目 → 往下滚**一屏** |

它们只做到「往下滚一屏」——框架不知道你的列表多高、更不知道你想去哪一条。
要滚到第 30 条，agent 得「滚一次 → 看一次 → 再滚」，**每一步都是一轮模型往返**（钱 + 延迟）。

给自己的 `scroll_orders { position }` 就一步到位，和 018 的 `reorder { item, position }` 是同一个道理：
**「一条动作管全部」比「每行一个动作」便宜**。

> 顺带一个会让人意外的细节：`v-tool` 写在**带 `v-scope` 的那个元素上**，它自己就属于这个区域
> （`nearestScope` 从元素本身往上找，包含自己）。所以整个表格滚出**页面**视口时，
> `scroll_orders` 也会跟着收起来 —— 那一刻该用的是 `pling_reveal_orders`。这个语义是对的：
> 「区域整块看不见」和「区域内部还有内容」是两件事。

### 4. 别忘了「减少动态效果」

`scrollBehavior(win)`：用户系统里开了 `prefers-reduced-motion: reduce` 就用**瞬时**滚动（`"auto"`）。

两个好处：无障碍（这是系统级偏好，页面本来就该尊重它），以及**不让 agent 白等**
—— 瞬时滚动没有动画，`settle` 就不会为它停 500ms。

### 5. 一直有人在动怎么办

`whenIdle` 有超时（`SETTLE_IDLE_TIMEOUT = 600ms`），**超时返回 `false`、不抛异常**。

理由是取舍：`settle` 落在**每一步动作**上。页面里有个永不停歇的动画（转圈的 loading、轮播图），
如果无限等，agent 的每一步都会挂死在那儿。600ms 之后照常取快照 —— 拿到的可能是滚动途中的一帧，
但**至少这一步不会被卡住**，而模型下一步还会重新看页面。

### 6. 和 `expect` 的关系

顺序是固定的，两者不打架：

```
run → observe → 等 expect（等**业务**承诺的结果）→ settle（等**页面**停下来）→ 取 after 快照 → diff
```

- 「接口还没回来」→ 那一步该写 `expect`（业务知道该等什么）；
- 「滚动 / 动画还没结束」→ **不用写**，`settle` 兜住（框架知道页面在动）。

## API 参考

`@plingjs/core`（`packages/core/src/pending.ts`）：

| 导出 | 说明 |
| --- | --- |
| `beginPending()` | 登记一件「还在动」的事，返回**幂等**的结束函数 |
| `trackPending(promise)` | 登记一个 promise：结束（含失败）之前都算在动 |
| `pendingCount()` | 此刻有几件事在飞（`0` = 静止） |
| `whenIdle(options?)` | 等页面停下；返回 `boolean`（超时 `false`，不抛异常）。`{ timeout=600, interval=20, confirmTicks=2, now?, sleep? }` |

`@plingjs/vue`（`packages/vue/src/scroll.ts`）：

| 导出 | 说明 |
| --- | --- |
| `scrollWatcher(win)` | 拿这个窗口的滚动观察器（没有窗口 → `null`）；同一个窗口只有一份 |
| `markScrolling(win)` | 框架自己发起滚动之前调（同步登记 + 续期） |
| `scrollBehavior(win)` | `prefers-reduced-motion` → `"auto"`，否则 `"smooth"` |
| `SCROLL_QUIET_MS` | `120`：多久没有新的滚动事件算「停下了」 |

`@plingjs/agent`：

| 导出 | 说明 |
| --- | --- |
| `defaultSettle()` | 循环默认的落定：宏任务 → `whenIdle` → 一帧 |
| `SETTLE_IDLE_TIMEOUT` | `600` |
| `SETTLE_IDLE_INTERVAL` | `20`（判定间隔；越小越灵敏，代价是空转） |

接线：`createPling()` 装上插件时就开始观察（`plugin.install` 里的 `scrollWatcher(document.defaultView)`）——
**业务什么都不用做**。

## 已知限制

- **只认 `scroll` 事件**：CSS 动画 / `transition` 没有独立信号（没接 `animationend` / `transitionend`）。
  一个 500ms 的展开动画期间取快照，量到的仍是中间态 —— 要等就得在该动作上写 `expect`；
- **安静期是经验值**：`SCROLL_QUIET_MS = 120`。超长惯性滚动（某些移动端）可能被提前判停；
- **超时还不能配**：`600ms` 是常量（`SETTLE_IDLE_TIMEOUT`），没有 `createPling({ settle: { timeout } })`；
- **跨 iframe 不通用**：iframe 里的滚动事件不会到达父窗口；
- **滚动位置没有进状态暴露**：模型看不到「列表滚到第几屏了」（它看到的是「哪些行的动作可见」，够了；
  真要暴露请用 `useAgentState`，别把整个容器状态倒出去）；
- **`settle` 是全局的**：它只负责「等页面停」，分不清「这一动是我引起的」还是「本来就在动」。

## 怎么验的

```bash
pnpm --filter @plingjs/case-022-vue-order-scroll test    # 59 passed
```

| 验什么 | 在哪 |
| --- | --- |
| 计数本身：登记 / 幂等 / `whenIdle` 的 confirmTicks / 超时不抛 | `packages/core/test/pending.test.ts`（9 条） |
| 滚动观察器：capture 收元素滚动 / 续期 / 安静后注销 / `markScrolling` / reduced-motion | `packages/vue/test/scroll.test.ts`（9 条） |
| `defaultSettle`：没人在动也返回、有人在动就等、一直动则到点走 | `packages/agent/test/settle.test.ts`（3 条） |
| **案例侧的对照组**：同一动作「不等落定」vs「等落定」 | `test/scroll-settle.test.ts`（8 条） |
| 循环的真实路径：没滚过去 → 先尝试 reveal，仍不可见 → `ACTION_UNAVAILABLE`；滚过去 → 审批成功 | 同上 |

对照组的两条是落定机制的核心（`test/scroll-settle.test.ts`）：

```
不等落定：changed.observed = false + 告警「没有观察到变化」，而 60ms 之后位置真的到了 → 那是时序误判
等落定：  changed.observed = true，回执里说得出滚进来 / 滚出去了哪些动作
```

手动验证（起 dev server）：

1. 点任务「滚到下面，审批最后一条」→ 浮窗「最近操作」里两步都在，第二步的成功 = 滚动真的等到了位；
2. 控制台的「页面此刻在动吗」在滚动期间是「在动」；
3. 把浏览器系统偏好设成「减少动态效果」→ 滚动变瞬时，`scroll_orders` 的回执仍然是「观察到了变化」
   （没有动画就没有等待 —— 这是设计，不是特例）。

## 踩坑（这一版撞出来的）

1. **「同步假设」是一整套，不是一行代码**：几何可见性 + 一帧 `settle` + 同步 diff，三者合起来才成立。
   只修其中一处，误判会换个地方冒出来（比如只把 `settle` 拉长，`pling_reveal_*` 的**登记**仍然晚于第一帧）。
2. **计数器必须幂等**：滚动观察器要「续期」，写法就是「先结束上一段、再开始新一段」，
   不幂等的话计数只增不减，`settle` 每次都要等到超时。
3. **core 只能有一份**：计数住在 `@plingjs/core`，`@plingjs/vue` 生产、`@plingjs/agent` 消费。
   打包时出现两份 core（比如某个包自己带了一份），两个计数器互相看不见 —— `settle` 会当场判「没在动」。
4. **`scroll` 事件不冒泡**：元素上的滚动，只有 window 上的**捕获**监听看得到。
5. **jsdom 里「滚动」这件事不存在**：`scrollTo` 连函数都没有（`typeof` 是 `undefined`）、
   `getBoundingClientRect()` 恒为 0、也没有任何 scroll 事件。所以案例测试里：
   - 装了「平滑滚动」的替身（分步推 `scrollTop` + 每步派发 `scroll`）；
   - 给表格装了「假布局」，而且必须是**挂载前**装好的全局替身 ——
     作用域在 `declare` 那一刻就会广播一次「我在不在视口里」，等挂载完再打补丁，
     整个区域已经被判成不在视口里了（记录、行内动作会一起消失）；
   - 几何判定要显式要（`createPling({ scopes: { visibility: "geometry" } })`）：
     浏览器里是默认，jsdom 里默认走观察器那条路。
6. **别用「立刻取快照」当基准**：对照组的意义就在这儿 —— 它是 016 之前的行为，不是「另一种实现」。
