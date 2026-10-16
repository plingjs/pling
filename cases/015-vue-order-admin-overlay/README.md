# 案例 015 · 订单后台 + 编辑弹窗（层叠）

**一句话**：业务代码只多了一行属性绑定（弹窗打开时给背景加 `inert` / `aria-hidden`，
真实 UI 库本来就这么干），agent 就知道「弹窗开着时，底下那些按钮点不到，为什么点不到」。

## 跑起来

```bash
pnpm install
pnpm --filter @pageelf/case-015-vue-order-admin-overlay dev     # 打开 /demo/
pnpm --filter @pageelf/case-015-vue-order-admin-overlay test    # 层叠 + agent 闭环 + 业务回归
```

右栏顶部有两行实时读数：**模型看到的状态**，以及**此刻「存在但不可用」的动作**（模板给模型看的是同一份）。
试试这组对比：

1. 点某一行（比如 SO-1001）的「编辑」→ 左栏弹出编辑弹窗；
2. 看右栏第二行读数：底下的行内动作（`approve@order:*` / `edit@order:*`）、
   连顶部的搜索和筛选（`search_query` / `set_status` / `toggle_sort`）全部变成「存在但不可用」，
   原因是「元素在 inert 子树里，被 `<section.admin>` 禁用」；
3. 点右栏任务「编辑 SO-1002 的备注（弹窗）」→ agent 打开弹窗、填备注、保存，备注真的写进列表。
   也可以直接在输入框里说「**SO-1042 备注改为 约吃饭**」：演示模式会把这句话里的订单号和备注文本
   替换进脚本（脚本模型读不懂语义，只能做替换 —— 但**说 A 就必须做 A**，见 `demo/replay-args.ts`）。
   步骤之间刻意留了约 0.6 秒的「人性化延迟」，否则弹窗会唰地开完又关掉，人看不清发生了什么
   （真模型不需要它：每一轮本来就有网络往返的延迟）。

## 这一版证明了什么

| 能力 | 对应文件 |
| --- | --- |
| 遮罩下的动作不可用，**且原因可读**（不是静默消失） | `test/overlay.test.ts`、`packages/vue/src/dom.ts` |
| 语义信号：祖先 `inert` / `aria-hidden` / `hidden`（不依赖布局，jsdom 里也成立） | `packages/vue/src/dom.ts` |
| 几何信号：命中测试（`elementFromPoint`）——「点下去会点到谁」 | `packages/vue/src/scope.ts` 的 `coverOf` |
| 同形状只留一条：126 个行内动作 = 1 条原因 | `packages/core/src/registry.ts` |
| 弹窗内的动作照常可用（活动层就是弹窗） | `src/components/EditDialog.vue` |

教程：`docs/TUTORIAL.md`；路线图与回填：`docs/PERCEPTION-01.md` 的 S1。
