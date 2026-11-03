# 工具钩子：统一拦截与改写

> 一句话：所有动作执行前后，都有同一个业务入口。

## 为什么需要

单个动作的规则写在声明里（`kind` / `confirm` / `available`）。但企业里还有一类**横切**规则：

- 下班后禁止删除订单；
- 所有工具结果里的手机号都要再脱敏一次；
- 每次工具调用都要落一条审计；
- 某个租户今天额度用完了，统一拦住写操作。

这类规则不属于某一个按钮，也不该在几十个 `run` 里各写一遍。`HookRegistry` 就是入口。

## 快速上手

```ts
import { HookRegistry } from "@plingjs/agent";

const hooks = new HookRegistry();

hooks.addPreToolUse(({ id, args }) => {
  if (id.startsWith("remove@order:") && new Date().getHours() >= 18) {
    return { blocked: true, reason: "18:00 之后不允许删除订单" };
  }
});

hooks.addPostToolUse(({ result }) => {
  // 返回一份新结果 = 替换；undefined = 不改
  return result;
});

createPling({
  agent: { hooks },          // 应用级：所有 <AgentDock> / runtime.session 共用
});
```

业务组件仍然只有一个 `<AgentDock />`，不需要为钩子改任何代码。

也可以只给某一个入口：

```vue
<AgentDock :hooks="hooks" />
```

## PreToolUse：执行前拦截

```ts
hooks.addPreToolUse(({ id, tool, args, turn }) => {
  if (tool === "export_orders") return { blocked: true, reason: "导出需要管理员审批" };
});
```

| 返回值 | 行为 |
| --- | --- |
| `{ blocked: true, reason }` | 不执行动作，模型收到 `HOOK_BLOCKED`，事件流里有一条「被拦截」 |
| `{ blocked: false }` / `undefined` | 继续 |
| `Promise<...>` | 支持异步（查权限接口、读远端开关） |

多个钩子按注册顺序执行；**第一个 blocked 就中断**，后面的不再跑。

## PostToolUse：执行后改写

钩子可以返回一份**新的 `ExecResult`**；它会被下一个钩子看到，并最终回填给模型与事件流：

```ts
hooks.addPostToolUse(({ result }) => {
  if ("error" in result) return;
  return {
    result: {
      ...result.result,
      data: { ...(result.result as { data?: object }).data, redacted: true },
    },
  } as typeof result;
});
```

返回 `undefined` 表示不改。也支持就地修改嵌套字段，但**替换整个结果请用返回值** ——
只改 `payload.result` 这个属性不会传回循环。

## 顺序与边界

```text
tool_call 事件
  → PreToolUse（按注册顺序，可中断）
  → 参数校验 / 权限 / 可用性 / 执行
  → PostToolUse（按注册顺序，可链式替换结果）
  → 事件流 + 工具回执
```

- `PreToolUse` 拿到的是已 JSON 解析的模型参数；**尚未**做 schema 规整与敏感值还原，也还没过权限闸门。
- 被拦截时只发 `blocked` 事件，不发 `tool_result`；模型仍会收到 `HOOK_BLOCKED` 工具消息。
- 钩子是**应用侧**扩展点，不是安全边界。真正的权限和限额必须在后端 / 薄 Node 层再做一遍。
- 未知动作（模型编了不存在的 id）不经过执行器，因此也不会触发 pre/post 钩子。
- 钩子抛错会中断这一步：循环收到 `EXECUTION_FAILED`，不会静默吞掉。
- `addPreToolUse` / `addPostToolUse` 返回移除函数；组件或插件卸载时调用，避免内存泄漏。

## 验证

```ts
const hooks = new HookRegistry();
hooks.addPreToolUse(() => ({ blocked: true, reason: "测试拦截" }));
```

```bash
pnpm --filter @plingjs/agent test loop runtime
pnpm --filter @plingjs/vue test agent-dock
```
