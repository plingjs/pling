# 案例 024 · 参数的语义（值域 / 动态选项 / 格式）

**一句话**：业务只多了一条流程声明 `update_order`，它的四个参数分别说清「允许填什么」——
订单号是**动态选项**（此刻真有哪些订单，带客户名）、状态是**静态值域**、
回款日是**真实日期**、备注有**长度上限**。模型传错时，框架在**确认与页面操作之前**拒绝，
并把可自救的信息还给模型。

```ts
const updateOrder = {
  id: "update_order",
  kind: "write",
  desc: "更新订单的状态、预计回款日与备注",
  params: [
    { name: "orderId", label: "订单号，例如 SO-1002", pattern: /^SO-\d{4}$/,
      options: () => orders.value.map((order) => ({ value: order.id, label: order.customer })) },
    { name: "status", label: "订单状态", values: ["pending", "approved", "rejected"] },
    { name: "due", label: "预计回款日，格式 YYYY-MM-DD", format: "date" },
    { name: "note", label: "备注，最多 20 个字符", maxLength: 20 },
  ],
  steps: [/* 10 步：清筛选 → 搜索 → 开弹窗 → 填三项 → 保存 → 清搜索 */],
};
```

```diff
-<section class="admin" :inert="editing ? true : undefined">
+<section class="admin" :inert="editing ? true : undefined" v-tool="[fillNote, deleteOrder, updateOrder]">
```

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-024-vue-order-params dev     # 打开 /demo/
pnpm --filter @plingjs/case-024-vue-order-params test    # 86 个用例（+ 1 个真模型用例默认跳过）
```

**接真模型**：把 `.env.example` 复制成 `.env.local`，填 `VITE_AGENT_BASE_URL` / `VITE_AGENT_MODEL` /
`VITE_AGENT_API_KEY`，重启 dev server。没配就是自带的脚本模型（不联网、不花钱）。

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-024-vue-order-params test real-model   # 会花 token
```

## 在浮窗里看什么

| 点这条任务 | 看什么 |
| --- | --- |
| **把 SO-1002 改成已通过，回款日 2026-11-30，备注「催款」** | 1 次 `update_order`、10/10 步；表格的状态 / 备注 / 回款日一起变；「最近操作」只有 1 行 |
| **（故意传错）回款日写成 2026-13-40** | 执行前报 `INVALID_PARAMS`；弹窗没打开、搜索框没变化、订单没被改 |
| 手动删掉 SO-1001 | 右上角「带约束的参数」里 `orderId` 从 42 项变 41 项，`scroll_orders` 的上界也从 42 变 41 |
| 打开编辑弹窗 | 弹窗里的 `dialog_status` / `dialog_due` / `dialog_note` 各自带着同一套约束 |

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 参数声明：`values` / `options` / `min` / `max` / `minLength` / `maxLength` / `pattern` / `format` | `packages/core/src/params.ts` |
| 动态选项 / 动态边界：每次快照与执行前重新求值 | `packages/core/src/params.ts` + `registry.ts` + `executor.ts` |
| 执行前校验：发生在确认闸门和页面操作之前，错误可行动 | `packages/core/src/executor.ts` |
| 动态 `resolveParams`：注册时那份 schema 不会被当成永恒真相 | `packages/core/src/types.ts` + `packages/vue/src/directive.ts` |
| `ParamChoice.label`：动态选项带上「人话名字」（前 8 个进 description） | `packages/core/src/params.ts` |
| 业务侧：一条带四种约束的流程 + 弹窗两个新字段 | `src/components/{OrderAdmin,EditDialog}.vue` |
| 案例测试：四类约束 / 动态刷新 / 执行前拒绝 / 10 步流程 | `test/params.test.ts` + `test/demo-dock.test.ts` |
| 真模型直接选 `update_order` 并填对三项 | `test/real-model.test.ts` |

教程：`docs/TUTORIAL.md`。相关案例：`cases/023-vue-order-flow`（复合动作）。
