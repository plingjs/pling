# 工具钩子（HookRegistry）

在动作执行前拦截、执行后改写结果。应用级接线：

```ts
import { HookRegistry } from "@plingjs/agent";

const hooks = new HookRegistry();
createPling({ agent: { hooks } });
```

也可以传给单个入口：`<AgentDock :hooks="hooks" />`。

## `HookRegistry`

| 方法 | 返回 | 说明 |
| --- | --- | --- |
| `addPreToolUse(handler)` | `() => void` | 注册前置钩子；返回移除函数 |
| `addPostToolUse(handler)` | `() => void` | 注册后置钩子；返回移除函数 |
| `firePreToolUse(payload)` | `Promise<{ blocked, reason? }>` | 按顺序执行；第一个 blocked 中断 |
| `firePostToolUse(payload)` | `Promise<ExecResult>` | 按顺序执行；返回最终结果 |

## Payload

```ts
interface PreToolUsePayload {
  id: string;                     // 页面声明里的原始 id
  tool: string;                   // 给模型的合法化工具名
  args: Record<string, unknown>;  // 模型参数的 JSON 解析结果；schema / 敏感值仍在执行器里处理
  turn: number;                   // 本次 send 内的第几轮
}

interface PostToolUsePayload extends PreToolUsePayload {
  result: ExecResult;
}
```

`PostToolUse` 的每个钩子拿到的是**上一个钩子处理后的结果**。

## Handler

```ts
type PreToolUseHandler = (payload: PreToolUsePayload) =>
  void | { blocked?: boolean; reason?: string } | Promise<void | { blocked?: boolean; reason?: string }>;

type PostToolUseHandler = (payload: PostToolUsePayload) =>
  void | ExecResult | Promise<void | ExecResult>;
```

- `PreToolUse` 返回 `{ blocked: true, reason }` → 动作不执行，模型收到 `HOOK_BLOCKED`。
- `PostToolUse` 返回 `ExecResult` → 替换当前结果；返回 `undefined` → 不改。
- 钩子抛错 → 这一步以 `EXECUTION_FAILED` 结束。

## 事件

被拦截时事件流会多一条：

```ts
{ type: "blocked", id, tool, reason }
```

`<AgentDock>` 的「最近操作」会显示原因；模型也会收到同样的原因，不需要业务再解释一遍。

## 边界

- 浏览器侧钩子不是安全边界；权限、配额、合规校验必须在服务端 / 薄 Node 层复做。
- 未知动作不经过执行器，不会触发钩子。
- 钩子按注册顺序执行；注册返回的移除函数应在插件卸载时调用。
