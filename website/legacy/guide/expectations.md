# 期望与等待（`expect` / `waitFor`）

> 一句话：**点下去了 ≠ 事情发生了。**给它一个「成功的判据」，框架会等到它成立再下结论。

## 它解决什么问题

真实页面是异步的：点「添加」要走一次接口，删一条要等网络往返，保存要等服务端确认。
而框架的判定是同步的 —— `run` 一返回就取快照、算 diff、下结论。于是有三类误判，
而且**都不报错**：

| 你以为 | 实际发生 |
| --- | --- |
| 回执 `ok: true` = 做成了 | 事件确实发出去了，但服务端可能还没确认（也可能根本拒绝） |
| 变更证据说「新增了一条」 | 快照是在接口回来**之前**取的，只能说「没有观察到变化」 |
| 模型基于新状态决定下一步 | 它看到的是旧状态 —— 于是重复提交，或说「我做了但看起来没生效」 |

同步的 demo 看不出这件事：所有状态当场就变了，「立刻」和「之后」没有区别。

## 打开它

在 `v-tool` 里加一个 `expect`：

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

| 字段 | 说明 |
| --- | --- |
| `expect.desc` | 人话版的期望（失败时原样带回给模型）：「新待办出现在列表里」 |
| `expect.check` | 判据：此刻世界符合期望了吗（同步 / 异步都行） |
| `expect.timeout` | 最长等多久（ms），默认 `2000`（`DEFAULT_WAIT_TIMEOUT`） |

## 三种结局

执行顺序是固定的：`run` → `observe` → **等期望** → `settle` → 取 after 快照 → diff。
所以「等过了」对变更证据同样生效。

| 结局 | 回执 |
| --- | --- |
| 成立了 | `{ ok: true, action: { id, description }, expect: "新待办出现在列表里", changed: { records: { added: ["t7"] } } }` |
| 超时没成立 | `EXPECTATION_FAILED`：「动作 `submit` **已经执行**，但没等到期望的结果：订单出现在列表里（等待上限 2000ms）…」 |
| `run` 自己抛错 | `EXECUTION_FAILED`（和以前一样，期望根本轮不到） |

两句要记住：

- **`EXPECTATION_FAILED` 不等于「没做」。** 动作是真的发出去了，只是页面没变成预期样子。
  所以措辞写死成「已经执行」；内置的 agent 还单独给它一条提示和一条系统规则 ——
  **先看页面变成了什么样，再决定要不要重来**（直接重试很可能变成重复下单）。
- **失败不重试、不阻断。** 框架只负责如实告知，下一步交给模型 / 人。

## 判据写什么

**读业务状态，别猜 DOM。**

```ts
// ✅ 业务自己最清楚「加进去了没有」
check: () => todos.lastAdded.value !== null

// ❌ 既会因重名误判，又把成败绑在渲染细节上
check: () => [...document.querySelectorAll(".item__text")].some((el) => el.textContent === text)
```

DOM 只在你确实没有业务状态可读时才用（比如「弹窗关掉了没」这种纯 UI 事实）。

另外：`check` 是**注册期捕获的闭包**（和 `run` 一样，不出现在「要不要重注册」的签名里）。
里面请读响应式来源（`ref` / `computed`），不要捕获渲染时算出来的普通值。

## 想在 `run` 里自己等：`waitFor`

`expect` 是声明式的那条路。如果你要等的不是「这一步的成败」（比如等一个转场动画），
直接在 `run` 里用同一个原语：

```ts
import { waitFor } from "@plingjs/vue";   // 从 @plingjs/core 拿也行，@plingjs/vue 只是顺手再导出一次

run: async () => {
  openDrawer();
  const ok = await waitFor(() => document.querySelector(".drawer") !== null, { timeout: 1000 });
  if (!ok) throw new Error("抽屉没打开");   // 抛出去 = EXECUTION_FAILED，回执里带着这句话
}
```

三条约定：

- **超时不抛异常，返回 `false`** —— 怎么处理由你决定；
- **判据自己抛的异常原样抛出** —— 那是你的 bug，吞掉只会让人查不到；
- 两次判定之间**让出一轮宏任务**（默认 30ms 一次）—— Vue 的更新在微任务里 flush，让出来它才落地。

## 顺带修正：注入的 `run` 现在真的会被 `await`

以前 `run: async () => { await api.save() }` 里的 promise **没人等** ——
框架在接口还没回来时就去取快照了，而且不报错。现在 `binding.run()` 会等你的 `run` 结束
（和 `expect` 不冲突：先等 `run`，再等 `expect`）。

## API 参考

| 导出 | 说明 |
| --- | --- |
| `waitFor(check, options?)` | 反复判定直到成立 / 超时；返回 `boolean`，超时**不**抛异常 |
| `DEFAULT_WAIT_TIMEOUT` | `2000` |
| `DEFAULT_WAIT_INTERVAL` | `30`（两次判定之间的间隔，ms） |
| `WaitForOptions` | `{ timeout?, interval?, now?, sleep?, signal? }`（后三个是测试注入点） |
| `Expectation` | `{ desc?, check, timeout? }` —— `v-tool` 的 `expect` 就是这个类型 |

## 已知限制

- **只有全局默认超时**：想改要逐个动作写 `timeout`，还没有 `createPling({ expect: { timeout } })`；
- **期望不影响可用性判定**：它是执行期的事，不进 `isAvailable`（所以清单里看不出「这个动作会等」）；
- **自动派生（L1）出来的动作没有 `expect`**：文案猜不出「该期待什么」。要等就写回 `v-tool` ——
  **id 可以保持一致**（`remove@行id` 本来就是派生规则），模型那边无感；
- 没有「网络空闲」这类全局判定（`networkidle`），只有你自己写的判据。

## 什么时候该用它

- 动作里有**异步**（接口 / 动画 / 等服务端确认）：写上它，成败才有人替你确认；
- 纯本地、同步生效的动作**不用写** —— 那只是多一次判定；
- **滚动 / 页面自己的动画不用写** —— 那是框架的事，见[时序与落定](/guide/timing)。

案例：[`cases/021-vue-todo-waitfor`](https://github.com/)（写操作 400ms 假后端；把演示控制台里的
「后端延迟」拨到 0，就能看见没有 `expect` 时那句「没有观察到变化」）。
