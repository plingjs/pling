# 案例 038 · 订单后台 + 应用级工具钩子（`HookRegistry`）

**一句话**：业务页面一行不改，只在 `main.ts` 给 `createPling` 传一份 `HookRegistry`，
就能在每次工具调用前后加横切规则 —— 删除前过风控、导出后补充审计字段。

`<AgentDock />`、`v-tool`、`useAgentTool` 都不认识钩子；这是框架的插件入口，
不是业务组件的第 N 个 prop。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-038-vue-tool-hooks dev     # http://localhost:5191/demo/
pnpm --filter @plingjs/case-038-vue-tool-hooks test
```

打开页面后：

1. 右下角「问助手」→「删除 SO-1001（默认会被风控拦住）」；
2. 行不会被删，模型收到 `HOOK_BLOCKED`，浮窗「最近操作」显示「已拦截：演示风控…」；
3. 右上角演示控制台取消勾选「删除前风控拦截」，再试一次，删除真正执行；
4. 点「导出当前订单 CSV」→ 回执里多出 `audited: true` 与 `auditedBy: "demo-hook"`，
   控制台的钩子记录能看到 `PostToolUse` 跑过。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 应用级接线：`createPling({ agent: { hooks } })` 自动交给 `<AgentDock />` | `demo/main.ts` |
| `PreToolUse` 在执行器之前拦截，业务函数不执行 | `demo/hooks.ts` + `packages/agent/src/loop.ts` |
| 拦截原因进入模型回执 `HOOK_BLOCKED`、`blocked` 事件与「最近操作」 | 同上 + `packages/agent/src/activity.ts` |
| `PostToolUse` 用**返回值**替换结果，模型 / 事件流看到同一份 | `demo/hooks.ts` + `packages/agent/src/hooks.ts` |
| 钩子注册返回移除函数，组件 / 插件卸载后不残留 | `test/hooks.test.ts` |
| 组件级 `<AgentDock :hooks>` 仍可覆盖应用级（就近原则） | `packages/vue/src/components/AgentDock.vue` |

## 开发者要改哪里

业务组件：**零改动**。应用入口多一行：

```ts
const pling = createPling({ agent: { hooks: createDemoHooks() } });
```

规则本身是一个普通对象：

```ts
const hooks = new HookRegistry();

hooks.addPreToolUse(({ id }) =>
  id.startsWith("remove@order:")
    ? { blocked: true, reason: "删除需要管理员审批" }
    : undefined,
);

hooks.addPostToolUse(({ id, result }) =>
  id === "export_orders_csv" && "result" in result
    ? { result: { ...result.result, data: { ...result.result.data, audited: true } } }
    : undefined,
);
```

教程：`docs/TUTORIAL.md`；文档站：`website/reference/agent-runtime-sessions-context-limits.md`。
业务底子来自 `cases/037-vue-function-tools`。
