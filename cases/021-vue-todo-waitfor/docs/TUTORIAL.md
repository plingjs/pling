# 期望与等待：确认结果真的出现

> 目标读者：正在把 Pling 接到**有接口延迟**的真实页面上的人。
> 前置：案例 019/020（同一份 Todo 业务）、主教程 [`docs/GUIDE.md`](../../../docs/GUIDE.md) §3.7。

## 介绍

### 到 020 为止，框架都活在一个「同步」的假设里

前面几个案例的 demo 全是同步的：点一下，状态当场就变了，Vue 当场重渲染。
于是框架在动作执行完之后**立刻**取快照做 diff —— 一直没出问题，因为「立刻」和「之后」没有区别。

真实页面不长这样。点「添加」要走一次接口，删一条要等网络往返，保存要等服务端确认。
**「点了」和「事情发生了」之间隔着一段时间**，而框架的判定是同步的：

| 你以为 | 实际发生 |
| --- | --- |
| 动作成功 → 回执 `ok: true` | 事件确实发出去了，但它可能被服务端拒绝 —— 这时没人知道 |
| 变更证据说「新增了一条」 | 快照是在接口回来**之前**取的，只能说「没有观察到变化」 |
| `EXPECTATION` / 后续动作基于新状态 | 模型看到的是旧状态，于是它重复提交、或者说「我做了但看起来没生效」 |

这不是「模型不够聪明」，是**框架没给它可判断的信息**。

### 这一版给出的东西

```diff
  <button
    type="button"
    @click="todos.remove(todo.id)"
+   v-tool="{
+     id: `remove@${todo.id}`,
+     kind: 'danger',
+     desc: `删除待办「${todo.text}」（不可逆）`,
+     expect: {
+       desc: `「${todo.text}」从列表里消失`,
+       check: () => !todos.items.value.some((item) => item.id === todo.id),
+     },
+   }"
  >
    删除
  </button>
```

三件事是新的：

1. **`expect`**：声明「这一步成功的判据」。执行流水线在 `run` 之后**等它成立**（默认最长 2s）再下结论。
2. **注入的 `run` 会被 `await`**：以前写 `async run() { await api() }` 也没人等你 —— 这是这一版修的框架 bug。
3. **成功回执里多一句 `expect`**：`{ ok: true, action: {...}, expect: "新待办出现在列表里", changed: {...} }`。

业务侧只多了一层「假后端」（`src/api/backend.ts`），把真实页面本来就有的延迟摆到明面上。

## 快速上手

```bash
pnpm --filter @plingjs/case-021-vue-todo-waitfor dev    # http://localhost:5173/demo/
```

1. 浮窗里说「**添加一条：买牛奶**」，盯着右上角的审计日志：`composer_submit` 会**停一下**才变成成功。
2. 点开浮窗「最近操作」，看这一步的回执：`变更：新增 1 行（t7）` + `expect：新待办出现在列表里`。
3. 把控制台里的「**后端延迟**」拨到 `0ms`，再说一次「添加一条：酸奶」——
   动作照样成功，但回执变回「没有观察到变化」。**同一个业务、同一份代码，差别只在有没有等。**

## 详细功能

### 1. `expect` 的三种写法与三种结局

```ts
// 最完整的写法
expect: {
  desc: "订单出现在列表里",          // 人话（失败时原样带回给模型）
  check: () => orders.value.length > 0,  // 判据（同步或异步都行）
  timeout: 5000,                    // 最长等多久，默认 2000（DEFAULT_WAIT_TIMEOUT）
}
```

三种结局：

| 结局 | 回执 |
| --- | --- |
| 成立了 | `{ result: { ok: true, expect: "订单出现在列表里", changed: … } }` |
| 超时没成立 | `{ error: { code: "EXPECTATION_FAILED", message: "动作 submit 已经执行，但没等到期望的结果：订单出现在列表里（等待上限 2000ms）…" } }` |
| `run` 自己抛错 | `EXECUTION_FAILED`（和以前一样，期望根本轮不到） |

**为什么失败也要强调「已经执行」**：说成「失败」，模型的第一反应是重试同一个动作 ——
而这是个**已经点下去**的提交，重试很可能变成重复下单。所以错误信息里写死「已经执行」，
`@plingjs/agent` 也把这条码单独接进错误提示（`loop.ts` 的 `withActionableHint`），
并给模型加了一条系统规则（`prompt.ts` 第 10 条）：**先看页面变成了什么样，再决定下一步**。

### 2. 判据要读业务状态，不要猜 DOM

这一版的 `composer_submit` 用的是：

```ts
check: () => todos.lastAdded.value !== null
```

`lastAdded` 是业务自己维护的读数（每次发起新增时清空、接口回来写进去）。为什么不用
「列表里有没有一条文案相同的」？因为那既会因重名误判，又把成败绑在「渲染细节」上。

**同一个道理**：能读业务状态就读业务状态。DOM 只在你没有业务状态可读时才用
（比如「弹窗关了没」这种纯 UI 事实）。

### 3. `waitFor`：想在 `run` 里自己等，也可以

`expect` 是「声明式」的那条路；如果你要等的东西不是「这一步的成败」（比如等一个转场动画），
直接在 `run` 里用它：

```ts
import { waitFor } from "@plingjs/vue";   // 从 @plingjs/core 拿也行，@plingjs/vue 只是顺手再导出一次

run: async () => {
  openDrawer();
  const ok = await waitFor(() => document.querySelector(".drawer") !== null, { timeout: 1000 });
  if (!ok) throw new Error("抽屉没打开");   // 抛出去 = EXECUTION_FAILED，回执里带着这句话
}
```

三条约定（`packages/core/src/wait.ts`）：

- **超时不抛异常，返回 `false`** —— 怎么处理由你决定；
- **判据自己抛的异常原样抛出** —— 那是你的 bug，吞掉只会让人查不到；
- 两次判定之间**让出一轮宏任务**（默认 30ms 一次）—— Vue 的更新在微任务里 flush，让出来它才落地。

### 4. 注入的 `run` 现在会被 `await`

这不是新 API，是**行为修正**：以前 `run: async () => { await api.save() }` 里的 promise 没人等，
框架在接口还没回来时就去取快照了 —— 你以为写了 `await` 就没事，其实没有。
现在 `binding.run()` 会等你的 `run` 结束（和 `expect` 互不冲突：先等 `run`，再等 `expect`）。

### 5. 和变更证据的配合

顺序是**固定的**：`run` → `observe` → **等期望** → `settle` → 取 after 快照 → diff。
所以「等过了」这件事对 `changed` 也是生效的：021 里新增的回执是 `changed.records.added = ["t7"]`（面板里的「变更：新增 1 行（t7）」），
而不是那句让人困惑的「执行前后快照没有观察到变化」。

### 6. 模型侧看到什么

- 成功：`{ ok: true, action: { id, description }, expect: "新待办出现在列表里", changed: {…} }`；
- 失败：`EXPECTATION_FAILED` + 「先确认页面现在的状态，不要立刻重复同一个动作」+ 当前可用动作清单。

`expect` **不进 descriptor**（模型不需要知道框架的判据代码），所以动作清单不会因此变长。

## API 参考

`v-tool` 的对象写法（`packages/vue/src/directive.ts` 的 `ToolOptionsBase`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `expect.desc` | `string`（可选） | 人话版的期望；失败时原样带回给模型 |
| `expect.check` | `() => boolean \| Promise<boolean>` | 判据 |
| `expect.timeout` | `number`（可选） | 最长等待（ms），默认 `DEFAULT_WAIT_TIMEOUT` = 2000 |

`@plingjs/core` 导出：

| 导出 | 说明 |
| --- | --- |
| `waitFor(check, options?)` | 反复判定直到成立 / 超时；返回 `boolean`，超时不抛异常 |
| `DEFAULT_WAIT_TIMEOUT` | 2000 |
| `DEFAULT_WAIT_INTERVAL` | 30（两次判定之间的间隔，ms） |
| `WaitForOptions` | `{ timeout?, interval?, now?, sleep?, signal? }`（后三个是测试注入点） |
| `Expectation` | 声明侧的判据类型 |

## 已知限制

- **默认超时只有全局常量**：想改要逐个动作写 `timeout`，还没有 `createPling({ expect: { timeout } })`；
- **失败不重试**：`EXPECTATION_FAILED` 不会自动再试一次，也不会阻断后续动作 —— 交给模型/人决定；
- **期望不影响可用性判定**：它是执行期的事，不进 `isAvailable`（所以清单里看不出「这个动作会等」）；
- **派生出来的动作没有 `expect`**：文案猜不出「该期待什么」。要等就写回 `v-tool`（这一版就是这么做的，
  **id 可以保持一致**，模型那边无感）；
- **`expect` 是注册期捕获的闭包**（和 `run` 一样，不在签名里）—— 里面请读响应式来源（ref / computed），
  不要捕获渲染时算出来的普通值；
- **平滑滚动 / 一帧 `settle` 的时序坑仍在**（`docs/INDEX.md` 的已知问题）：那是同一类问题的另一面，
  留给下一步。

## 怎么验的

```bash
pnpm --filter @plingjs/case-021-vue-todo-waitfor test    # 104 passed / 2 skipped
```

| 验什么 | 在哪 |
| --- | --- |
| `waitFor` 本身：立即成立 / 轮询 / 超时 / 判据抛异常 / 取消 | `packages/core/test/wait.test.ts`（7 条） |
| 流水线：等完再取证据、`EXPECTATION_FAILED` 的措辞、`settle` 的顺序、run 抛错不受影响 | `packages/core/test/expect.test.ts`（7 条） |
| Vue 侧：`expect` 进 binding 不进 descriptor、异步 `run` 被 await | `packages/vue/test/expect.test.ts`（3 条） |
| 循环：错误提示带「不要立刻重复同一个动作」+ 可用动作清单 | `packages/agent/test/loop.test.ts` |
| 案例：慢后端下三种动作的成败判定 + 对照组 | `test/expect.test.ts`（5 条） |

## 踩坑（这一版撞出来的）

1. **注入的 `run` 从来没被 `await` 过**：`runInjected()` 调完就 `return`，返回的 promise 谁也不管。
   同步业务看不出来，一上异步就全错（而且**不报错**，只是快照取早了）。这一版修掉了，并补了用例。
2. **判据别读「会被清空的值」**：最初想用 `check: () => draft.value === ""`（输入框被清空说明提交成功），
   结果 `draft` 是**渲染时**的值、清空又发生在提交之后 —— 判据得读**业务状态**（于是有了 `lastAdded`）。
3. **派生动作给不了 `expect`**：020 里删除是派生的，想让它「可等」只能在那一行写回 `v-tool`。
   好消息是**id 不用变**（`remove@行id` 本来就是派生规则），所以模型的清单几乎无感 ——
   这一版顺手把「先自动派生 → 需要语义时写回显式声明」这条路走了一遍。
4. **`expect` 也要进「什么时候重注册」的考量**：它和 `run` 一样是内联函数，放进签名会每次渲染都重注册，
   所以两者都被签名忽略（代价：闭包捕获的是注册那一刻的响应式来源，读 ref 才安全）。
