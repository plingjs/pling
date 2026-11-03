# 函数级工具：没有按钮的活儿

> 一句话：有些操作不属于任何元素。给一个函数，就能交给 agent。

## 为什么需要

页面上大部分能力都能落到一个元素上：按钮、输入框、菜单。于是 `v-tool` 就够了。

但企业应用里总有一批操作**没有落点**：

- 批量通过当前所有待审批订单；
- 导出当前筛选 / 搜索后的列表；
- 同步到 CRM、刷新缓存、触发对账。

以前只有两条路：造一个隐藏按钮（人看不见，agent 却要点它），或者干脆做不到。
`useAgentTool` 给第三条路：**声明实现，不声明元素**。

## 快速上手

在业务组件的 `setup()` 里，紧挨着业务函数写：

```ts
import { useAgentTool } from "@plingjs/vue";

function approveAllPending() {
  const targets = orders.value.filter((order) => order.status === "pending");
  for (const order of targets) order.status = "approved";
  return { approved: targets.length, ids: targets.map((order) => order.id) };
}

useAgentTool({
  id: "approve_all_pending",
  desc: "批量通过当前所有待审批订单（可能不止一条）",
  kind: "write",
  available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单"),
  run: () => approveAllPending(),
});
```

模型看到的动作清单里会多一条：

```text
- approve_all_pending（工具 / write）批量通过当前所有待审批订单（可能不止一条）
```

用户说「把所有待审批的都通过」，agent 就会调用它。没有按钮，没有隐藏 DOM。

## 和 `v-tool` 的关系

两者共用**同一条执行管线**。函数级工具不是另一套权限系统，也不是另一套审计：

| 能力 | `v-tool` | `useAgentTool` |
| --- | --- | --- |
| 动作清单 / 快照 | 有 | 有（原语 `call`，显示为「工具」） |
| `desc` | 必填 | 必填 |
| `params` / 动态选项 / 参数规整 | 有 | 有 |
| 敏感值 `&#123;&#123;p:…&#125;&#125;` 还原 | 有 | 有 |
| `kind` / `confirm` / 确认闸门 | 有 | 有 |
| 事件流 / 「最近操作」/ 审计 | 有 | 有 |
| `expect`（等结果成立） | 有 | 有 |
| 视口 / 遮挡 / 滚动 / 存在感 | 有 | 不适用（没有元素） |
| 生命周期 | 元素挂载 / 卸载 | 组件 `setup()` / 卸载 |

所以开发者不用记第二套概念：会写 `v-tool`，就会写 `useAgentTool`。

## 返回值会回给模型

业务函数经常知道「做了多少」，这个信息比「动作成功」有用：

```ts
useAgentTool({
  id: "export_orders_csv",
  desc: "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）",
  kind: "read",
  params: [{ name: "format", label: "导出格式（默认 csv）", values: ["csv", "json"], optional: true }],
  run: (args) => exportOrdersCsv(String(args.format ?? "csv")),
});
```

如果 `exportOrdersCsv()` 返回：

```ts
{ rows: 42, file: "orders.csv", format: "csv" }
```

模型收到的工具回执是：

```json
{
  "result": {
    "ok": true,
    "action": { "id": "export_orders_csv", "description": "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）" },
    "data": { "rows": 42, "file": "orders.csv", "format": "csv" }
  }
}
```

三条规则：

- 返回 `undefined` → 回执里**没有** `data`（老的 `v-tool` 注入实现完全不受影响）。
- 返回值做有界序列化：深度 3、数组 20 项、对象 20 个字段、字符串 300 字；超出会留下「还有多少」。
- 值里的敏感真值在出站前换回 `&#123;&#123;p:…&#125;&#125;`，不会因为「业务函数返回了它」而泄漏。

## 可用性：返回字符串就是原因

```ts
useAgentTool({
  id: "approve_all_pending",
  desc: "批量通过当前所有待审批订单",
  available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单"),
  run: () => approveAllPending(),
});
```

不可用时，动作会进 `Actions that exist but are unavailable right now` 段，**原因原样给模型**：

```text
- approve_all_pending：当前没有待审批订单（批量通过当前所有待审批订单）
```

模型不会因为「清单里突然没这条」而说「这个页面没有这个功能」。

## 安全：agent 有了一个看不见的入口

函数级工具没有元素，也就没有「用户看得见这个按钮」这层天然约束。默认策略是 fail-closed：

- 省略 `kind` → 按 `write` 处理；
- 真危险的操作显式写 `kind: "danger"` 或 `confirm: true`；
- 复杂的多步操作仍然可以用 `steps` 复合成一个 tool，但 `useAgentTool` 这一版只接单函数（需要流程时用 `v-tool` 的 `steps`）。

一个实用判断：

- 页面上**已经有**按钮 / 菜单 → 用 `v-tool`。人和 agent 操作同一个控件，不容易出现两套逻辑。
- 这件事**不该让人点**，或不知道该放哪 → 用 `useAgentTool`。
- 同一份业务函数既能被按钮调用、也能被 agent 调用时，让两边都调它。

## 生命周期

```ts
// 组件内：卸载自动注销
useAgentTool({ ... });

// 组件外：一直有效，调用方自己收摊
```

在 `setup()` 里调用时，框架用 `onScopeDispose` 自动注销 —— 不会在页面切换后留下幽灵动作。

## 验证

案例：`cases/037-vue-function-tools`。

```bash
pnpm --filter @plingjs/case-037-vue-function-tools dev
pnpm --filter @plingjs/case-037-vue-function-tools test
```

打开页面后：

1. 右栏「人工对照」点「通过全部待审批」→ 列表里待审批清零；
2. 右下角打开助手，输入「一键通过所有待审批订单」→ 效果相同，且「最近操作」里有一条 `approve_all_pending`；
3. 再试「导出当前订单 CSV」「把订单同步到 CRM」。

右栏按钮**没有 `v-tool`**。它们只是证明：人工和 agent 调的是同一份业务函数。

## 已知限制

- 没有元素，因此没有视口裁剪 / 遮挡判断 / 存在感高亮 —— 这些能力对它有意义的场合本来就不存在。
- 返回值是有界的；不要指望把整张表或整个 SDK 响应塞回上下文。
- 需要复合步骤（打开弹窗 → 填 → 保存）时，用 `v-tool` 的 `steps`；`useAgentTool` 是「一次函数调用」。
- 确认闸门仍由 `kind` / `confirm` 决定；默认不打断用户，危险操作请自己标。
