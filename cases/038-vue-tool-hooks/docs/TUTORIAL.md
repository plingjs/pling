# 应用级工具钩子

> 前置：037 已经有完整订单后台，并用 `useAgentTool` 登记了批量审批、导出、同步 CRM。
> 这一版解决另一个问题：**业务逻辑没错，但组织要求每一步前后都加规则**。

## 介绍

企业项目里经常有这类需求：

- 删除订单之前必须过风控 / 合规检查；
- 导出以后必须补一份审计标识，模型拿到的回执也要带；
- 某个租户在夜间禁止写操作；
- 所有工具失败都追加一条统一的错误后缀；
- 插件卸载时，它加的规则必须一起消失。

把这些写进每一个 `run` 里，会污染业务；写进后端又拿不到「这一页此刻要做什么」的上下文。
`HookRegistry` 就是这条横切缝：**不改动作声明，也不改业务函数**。

这一版保持业务组件零改动，只在应用入口接一次钩子：

```ts
const pling = createPling({ agent: { hooks: createDemoHooks() } });
```

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-038-vue-tool-hooks dev     # http://localhost:5191/demo/
pnpm --filter @plingjs/case-038-vue-tool-hooks test
```

最小接法：

```ts
import { HookRegistry } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";

const hooks = new HookRegistry();

hooks.addPreToolUse(({ id }) => {
  if (id.startsWith("remove@order:")) {
    return { blocked: true, reason: "删除需要管理员审批" };
  }
});

const pling = createPling({ agent: { hooks } });
```

业务页面仍然只有一个标签：

```vue
<AgentDock />
```

不需要 `:hooks`，更不需要在每个按钮旁边再写一遍规则。

## 详细功能

### 1. 删除前拦截：`PreToolUse`

本案例的风控规则：

```ts
hooks.addPreToolUse(({ id }) => {
  if (!policy.blockDeletes || !id.startsWith("remove@order:")) return;
  const orderId = id.slice("remove@order:".length);
  const reason = `演示风控：删除 ${orderId} 需要管理员审批（关闭「删除风控」后可重试）`;
  return { blocked: true, reason };
});
```

执行顺序是：

```text
tool_call 事件 → PreToolUse → （通过才）确认闸门 → executor → PostToolUse → tool_result
```

所以拦截发生时：

- 业务删除函数**没有执行**，那一行还在；
- 模型收到的工具回执是 `HOOK_BLOCKED`，不是静默失败；
- 事件流里有 `blocked`，`<AgentDock>` 的「最近操作」显示「已拦截」和原因；
- 如果业务也监听 `@event`，同样能接住 `blocked` 写进自己的审计。

注意：`blocked` 不是一次成功的 `tool_result`；业务审计不要只监听 `tool_result`，否则会漏掉拦截。

### 2. 导出后补充：`PostToolUse`

```ts
hooks.addPostToolUse(({ id, result }) => {
  if (id !== "export_orders_csv" || !("result" in result)) return;
  return {
    result: {
      ...result.result,
      data: { ...result.result.data, audited: true, auditedBy: "demo-hook" },
    },
  };
});
```

这里最重要的不是「改了对象」，而是**返回了一份新结果**：

- 下一个 `PostToolUse` 收到的是这份新结果；
- 循环用最终结果判断成功 / 失败；
- `tool_result` 事件、模型下一轮看到的工具消息、「最近操作」全部是同一份。

只写 `payload.result = ...` 不会生效 —— 那只是改了回调里的局部引用。API 用返回值表达替换，
就是这个原因。

### 3. 多钩子的顺序

`addPreToolUse` / `addPostToolUse` 都按注册顺序执行：

- `PreToolUse`：任意一个返回 `{ blocked: true }` 就立即中断，后面的前钩子不再跑；
- `PostToolUse`：前一个的返回值成为后一个的输入，最后那份才是最终回执；
- 返回 `undefined` 表示「这一步我不改」。

所以顺序本身也是语义：先做权限，再做脱敏，最后做审计，和注册顺序一致最不容易出错。

### 4. 开关与生命周期

演示里的两个开关直接改策略对象，钩子每次执行时读取当前值，因此不需要重建应用：

- 取消「删除前风控拦截」→ 同一个删除动作真正执行；
- 取消「导出回执补充 audited」→ 回执恢复成框架原始结果。

注册函数会返回一个移除函数：

```ts
const off = hooks.addPreToolUse(handler);
off();
```

插件卸载、路由切换、组件销毁时必须调用它；否则规则会留在 registry 里，变成「幽灵拦截」。

### 5. 应用级与组件级

优先级和模型配置一致，**就近覆盖**：

1. 组件上 `<AgentDock :hooks="localHooks" />`；
2. 应用级 `createPling({ agent: { hooks } })`；
3. 都没有 → 运行时自动创建一份空 `HookRegistry`。

多数项目只会有应用级一份。组件级适合「这个页面单独多一条规则」的局部场景。

## API 参考

```ts
class HookRegistry {
  addPreToolUse(handler: PreToolUseHandler): () => void;
  addPostToolUse(handler: PostToolUseHandler): () => void;
  firePreToolUse(payload: PreToolUsePayload): Promise<{ blocked: boolean; reason?: string }>;
  firePostToolUse(payload: PostToolUsePayload): Promise<ExecResult>;
}

interface PreToolUsePayload {
  id: string;              // 页面原始 id，如 remove@order:SO-1001
  tool: string;            // 给模型的合法 function name
  args: Record<string, unknown>;
  turn: number;
}

interface PostToolUsePayload extends PreToolUsePayload {
  result: ExecResult;
}

type PreToolUseHandler = (payload: PreToolUsePayload) =>
  void | { blocked?: boolean; reason?: string } | Promise<void | { blocked?: boolean; reason?: string }>;

type PostToolUseHandler = (payload: PostToolUsePayload) =>
  void | ExecResult | Promise<void | ExecResult>;
```

| 位置 | 说明 |
| --- | --- |
| `id` | 已解析回真实动作 id；行内模板调用也会还原成 `remove@order:SO-1001` |
| `tool` | 模型实际调用的 function name，适合按协议名匹配 |
| `args` | 已解析成对象的参数；参数校验在钩子之前还是之后见下方「已知限制」 |
| `turn` | 当前这次 `run` 内的轮次，从 1 开始 |
| `result` | `PostToolUse` 独有；执行器返回的原始结果，可能含 `error` |

## 原理

钩子挂在 `@plingjs/agent` 的循环里，而不是 Vue 或 DOM 上。一次工具调用大致是：

```text
模型给出 tool_call
  → 解析 id / 参数
  → emit tool_call
  → firePreToolUse
      ├─ blocked → emit blocked → 回填 HOOK_BLOCKED → 结束
      └─ 通过 → pace → executor.execute
  → firePostToolUse（链式替换 result）
  → 根据最终 result 记 telemetry
  → emit tool_result
  → 把最终 result 回填给模型
```

因此它天然覆盖：

- 元素动作、函数级工具、复合流程、生成式滚动 / 揭示动作；
- 浏览器 `LocalSession` 与将来的 `RemoteSession`（只要它们复用同一个循环）。

它不关心 Vue，也不认识 `<AgentDock />`；Vue 适配器只负责把应用级 registry 传进去。

## 验证

```bash
pnpm --filter @plingjs/case-038-vue-tool-hooks test
```

重点用例：

- `test/hooks.test.ts`：应用级传递、组件级覆盖、Pre 拦截、Post 替换、移除注册；
- `test/demo-dock.test.ts`：真实 App 里删除被拦、关掉风控后真正删除、导出回执带 `audited`；
- 其余用例继承 037，确认钩子没有破坏原有订单操作。

手工验证：

1. 打开 `/demo/`，点「删除 SO-1001（默认会被风控拦住）」；
2. 确认 SO-1001 仍在列表、浮窗「最近操作」显示「已拦截」；
3. 右上角取消「删除前风控拦截」，再点一次，行消失；
4. 点「导出当前订单 CSV」，在演示控制台的钩子记录里看到 `post / export_orders_csv`。

## 已知限制

- 钩子读到的 `args` 是解析后的对象，但**参数校验**仍在执行器里；被 Pre 拦截时不会先做 schema 校验。
- `PostToolUse` 只在动作真正执行后运行；被拦截的步骤没有「后置结果」可改。
- `PostToolUse` 返回的必须是完整 `ExecResult`，不是任意值。想保留原回执就展开它，别只返回 `data`。
- 钩子是**进程内**规则：它不能替代服务端鉴权。真正的权限边界仍应在后端，前端钩子只负责体验与即时风控。
- 钩子异常目前按普通异常向上抛（会中断这一步）；需要「规则自身失败也不阻塞业务」时，请在 handler 内自行 try/catch 并返回 `undefined`。
