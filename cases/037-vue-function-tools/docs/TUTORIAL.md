# 函数级工具：没有按钮的业务操作

> 前置：016 已经有完整的订单后台（`v-tool` 行内动作、`v-record` 行数据、状态暴露）。
> 这一版解决另一类需求：**有些操作根本不属于任何一个元素**。

## 介绍

页面上大部分能力都能落到一个元素上：按钮、输入框、菜单。`v-tool` 处理这一类。

但企业应用里总有一批操作没有落点：

- 批量通过当前所有待审批订单；
- 导出当前筛选 / 搜索后的列表；
- 同步到 CRM、刷新缓存、触发对账。

它们以前只有两条路：造一个隐藏按钮（人看不见，agent 却要点它），或者干脆做不到。
`useAgentTool` 给第三条路：**声明实现，不声明元素**。

这一版把三个真实操作接进来，并且保留右栏「人工对照」按钮 —— 证明人工和 agent
调用的是**同一份业务函数**，而不是为 agent 另写一套逻辑。

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-037-vue-function-tools dev     # 打开 /demo/
pnpm --filter @plingjs/case-037-vue-function-tools test
```

接入一共三处，都在 `src/components/OrderAdmin.vue`：

```ts
import { useAgentTool } from "@plingjs/vue";

useAgentTool({
  id: "approve_all_pending",
  desc: "批量通过当前所有待审批订单（可能不止一条）",
  kind: "write",
  available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单"),
  run: () => approveAllPending(),
});

useAgentTool({
  id: "export_orders_csv",
  desc: "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）",
  kind: "read",
  params: [{ name: "format", label: "导出格式（默认 csv）", values: ["csv", "json"], optional: true }],
  run: (args) => exportOrdersCsv(String(args.format ?? "csv")),
});

useAgentTool({
  id: "sync_crm",
  desc: "把当前全部订单同步到 CRM（不改变页面上的订单状态）",
  kind: "write",
  run: () => syncCrm(),
});
```

没有新组件、没有隐藏按钮、没有 `v-tool`。

打开页面后：

1. 右栏「人工对照」→「通过全部待审批」：14 条待审批清零；
2. 右下角打开助手 →「一键通过所有待审批订单」：效果相同；
3. 看「最近操作」：一条 `approve_all_pending`，成功，回执里带着 `data.approved = 14`。

## 详细功能

### 1. 动作清单里的样子

```text
- approve_all_pending（工具 / write）批量通过当前所有待审批订单（可能不止一条）
- export_orders_csv（工具 / read）导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）
- sync_crm（工具 / write）把当前全部订单同步到 CRM（不改变页面上的订单状态）
```

原语是 `call`，给模型看的标签是「工具」；`fidelity` 恒为 `high` —— 实现是开发者写的，
不存在「DOM 模拟不准」。它不参与视口 / 遮挡 / 滚动裁剪，也没有存在感高亮（没有目标可圈）。

### 2. 可用性：字符串就是原因

```ts
available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单")
```

没有待审批时，动作进「存在但现在不可用的动作」，原因原样给模型：

```text
- approve_all_pending：当前没有待审批订单（批量通过当前所有待审批订单）
```

模型不会因为「清单里突然没这条」而说「这个页面没有这个功能」。

### 3. 返回值进 `data`

```ts
function approveAllPending() {
  const targets = orders.value.filter((order) => order.status === "pending");
  for (const order of targets) order.status = "approved";
  return { approved: targets.length, ids: targets.map((order) => order.id) };
}
```

回执：

```json
{
  "result": {
    "ok": true,
    "action": { "id": "approve_all_pending", "description": "批量通过当前所有待审批订单（可能不止一条）" },
    "data": { "approved": 14, "ids": ["SO-1001", "SO-1004", "…"] }
  }
}
```

返回 `undefined` 时回执里不会出现 `data`。返回值有界：深度 3、数组 20 项、对象 20 个字段、
字符串 300 字；超出的部分会留下「还有多少」。敏感真值在出站前换回 `{{p:…}}`。

### 4. 参数与确认：和 `v-tool` 完全一样

导出工具声明了 `format`，枚举之外的 `xlsx` 会在参数校验阶段被拦住（`INVALID_PARAMS`），
不会跑到业务函数里。

确认策略也相同：

```ts
useAgentTool({ id: "sync_crm", desc: "…", kind: "danger", confirm: true, run: () => syncCrm() });
```

本案例为了让脚本演示直接跑完，`sync_crm` 没有开确认；真实项目里对外部系统写数据建议显式打开。

### 5. 人工对照按钮为什么没有 `v-tool`

右栏三个按钮直接调用 `approveAllPending()` / `exportOrdersCsv()` / `syncCrm()`。
它们**不是** agent 的入口，所以没有声明；agent 看到的动作只有三条 `useAgentTool`。
这也是推荐的接法：同一份业务函数，按钮和 agent 都调它，不要写两份。

### 6. 生命周期

在 `setup()` 里调用 → 组件卸载时自动注销。测试里直接断言了：

```ts
wrapper.unmount();
expect(pling.registry.get("approve_all_pending")).toBeUndefined();
```

## API 参考

```ts
interface AgentToolOptions {
  id: string;
  desc: string;
  kind?: "read" | "write" | "danger";
  confirm?: boolean | "always";
  params?: readonly ToolParam[] | JsonSchema;
  available?: () => boolean | string;
  expect?: Expectation;
  run: (args: Record<string, unknown>) => unknown;
}

useAgentTool(options): void;
```

| 字段 | 说明 |
| --- | --- |
| `id` | 稳定 id，与 `v-tool` 共享命名空间；重复会抛 `DUPLICATE_ACTION_ID` |
| `desc` | 必填；模型只靠它判断工具是干什么的 |
| `kind` | 省略按 `write`（fail-closed） |
| `confirm` | `true` 要问；`"always"` 每次问；`false` 明确不问 |
| `params` | 与 `v-tool` 相同的小写法 / JSON Schema |
| `available` | 返回 `false` 用通用原因；返回字符串则原样作为原因 |
| `expect` | `run` 之后等它成立；超时报 `EXPECTATION_FAILED` |
| `run` | 拿到校验过、敏感代号已还原的参数；返回值进 `data` |

## 原理

`useAgentTool` 只做三件事：

1. 把选项翻译成一个 `Binding`：`descriptor.primitive = "call"`，`fidelity = "high"`；
2. `registry.bind()` 注册，随 Vue scope 注销；
3. `isAvailable` 只看开发者声明的 `available()`（没有元素可检查）。

之后完全走现有执行流水线：敏感值还原 → 参数校验 → 权限确认 → `run` → `expect` →
快照 diff → 成功回执。`call` 原语在 core 里没有 DOM 分支：没有 `reveal`、没有 `presence`、
没有可见性判断；`validateArgs` 的基础 schema 为空，参数全部来自声明。

## 验证

```bash
pnpm --filter @plingjs/case-037-vue-function-tools test
```

重点用例：

- `test/function-tools.test.ts`：注册 / `available` / `data` / 参数枚举 / 同步 / 卸载 / 人工对照；
- `test/demo-dock.test.ts`：三条脚本任务端到端跑通，业务 DOM 与审计都真的变了；
- `test/records.test.ts` / `test/state-exposure.test.ts`：新增工具与状态没有破坏原有感知。

框架侧：

```bash
pnpm --filter @plingjs/vue test tools
pnpm --filter @plingjs/agent test prompt
```

## 已知限制

- 没有元素，因此没有视口裁剪 / 遮挡判断 / 存在感高亮。
- 返回值有界；不要指望把整张表或整个 SDK 响应塞回上下文。
- 需要复合步骤（打开弹窗 → 填 → 保存）时，用 `v-tool` 的 `steps`；`useAgentTool` 是「一次函数调用」。
- 确认闸门仍由 `kind` / `confirm` 决定；默认不打断用户，危险操作请自己标。
