# 人工接力：把步骤交还给用户

> 目标读者：把 agent 接进自己 Vue 项目的前端工程师。
> 这一版回答的是「**有些步骤 agent 不能做，也不该假装能做**」：
> 验证码、滑块、本人复核，怎么在同一个会话里交还给人，再由人交回给 agent。

---

## 介绍

### 确认不等于接力

前面几版有「确认闸门」：危险动作执行前，面板问一句「批准本次 / 拒绝」。
那是**人批准 agent 做**。但真实业务里还有另一类步骤：

- 图形验证码 / 短信验证码；
- 滑块、点选、人脸识别；
- U 盾 / 证书签名；
- 「请本人核对后确认」这类合规要求。

这些步骤 agent **根本做不了**；用确认闸门也不对 —— 人点「批准」不代表验证码已经输入。
所以本版新增 `handoff`（人工接力）：**人来做，agent 等**。

### 业务场景

案例是一个完整版 Todo。点「导出待办」时，业务要求本人输入图形验证码：

```text
点「导出待办」
  → 打开导出面板
  → 人在面板里输入验证码
  → 点「确认导出」
  → 导出结果生成
```

agent 可以完成「打开面板」，但「输入验证码并确认」必须停下。
框架把这一步声明成 `handoff`，聊天窗显示「请你接管」，等用户完成后继续。

---

## 快速上手

```bash
pnpm install
cp .env.example .env.local       # 填 VITE_AGENT_API_KEY；改完重启 dev server
pnpm --filter @plingjs/case-027-vue-handoff dev
```

右下角「Todo 助手」→ 输入 `导出待办`。

### 只看三处代码

| 文件 | 内容 |
| --- | --- |
| `demo/main.ts` | `createPling()` + `app.use(pling.plugin)` |
| `demo/App.vue` | `<AgentDock />` |
| `src/components/TodoExport.vue` | `export_submit` 上的 `handoff` 声明 |

---

## 详细功能

### 1. 声明人工步骤

```vue
<button
  type="button"
  @click="todos.confirmExport()"
  v-tool="{
    id: 'export_submit',
    desc: '确认导出全部待办（需要本人输入图形验证码）',
    kind: 'write',
    handoff: {
      reason: '请本人输入图形验证码，然后点击「确认导出」',
      expect: {
        desc: '导出结果已经生成',
        check: () => todos.exported.value !== null,
        timeout: 3000,
      },
    },
  }"
>
  确认导出
</button>
```

三种写法：

```ts
handoff: true
// 用 desc 当原因

handoff: '请本人输入验证码'
// 直接给一句原因

handoff: { reason: '…', expect: { desc: '…', check: () => … }, timeout: 300_000 }
// 原因 + 成功判据 + 等待上限
```

关键语义：

- **执行器不执行 `run`**。这一步由用户亲手做，框架只负责等待和验收；
- **不再叠加 confirmation**。用户亲手完成本身就是批准，先「批准」再「我已完成」是重复；
- **`expect` 强烈建议写**。否则「我已完成」只是口头承诺，框架无法区分真完成与误点。

### 2. 放进复合动作：agent 仍然只发起一次

工具栏上的「导出待办」是一条流程：

```ts
{
  id: 'export_todos',
  desc: '导出全部待办（打开面板，然后请用户亲自输入验证码并确认）',
  steps: [
    { action: 'open_export', desc: '打开导出面板' },
    { action: 'export_submit', desc: '请用户输入验证码并确认导出' },
  ],
}
```

模型只看到一个工具 `export_todos`。框架执行第 1 步打开面板，到第 2 步发现它声明了
`handoff`，于是停下来请用户接管。用户完成后，流程继续收尾，回执里的逐步账本会标出「人工」。

::: tip 不要把 handoff 写在整条流程上
写在 `steps` 所在的动作上，会表示「整条流程都由人完成」，`steps` 不会执行（开发期会告警）。
正确做法是把它写在**需要人做的那一步**的动作上。
:::

### 3. 用户看到什么

聊天窗出现一条蓝色接管条：

```text
请你接管这一步  export_submit
请本人输入图形验证码，然后点击「确认导出」
请在页面上亲自完成，然后点「我已完成」。agent 会等你。
[我已完成] [取消]
```

「最近操作」里，同一步先是「等待人工：…」，然后变成「人工步骤已完成」；
流程行里会显示 `export_submit（人工）✓`。

会话事件流里也能观察到：

```ts
{ type: 'handoff', id: 'export_submit', status: 'requested', reason: '…' }
{ type: 'handoff', id: 'export_submit', status: 'completed', reason: '…' }
```

### 4. 三种结局，都 fail-closed

| 用户操作 | 执行结果 | 模型拿到什么 |
| --- | --- | --- |
| 点「我已完成」，`expect` 成立 | 成功 | 成功回执 + `handoff: { reason, actor: "user" }` + `expect` 读数 |
| 点「我已完成」，`expect` 不成立 | 失败 | `HANDOFF_FAILED`：不要重复触发，先问用户卡在哪 |
| 点「取消」 | 失败 | `HANDOFF_CANCELLED`：先问用户接下来怎么做 |
| 超时（默认 5 分钟） | 失败 | `HANDOFF_TIMEOUT`：同上 |
| 应用没有接力通道 | 失败 | `HANDOFF_FAILED`：框架不会偷偷替用户点 |

系统提示里还有一条规则：标着「需人工」的动作不要重复调用，不要猜验证码。

### 5. 人的输入不注册成动作

本案例的验证码输入框**没有** `v-tool`：

```vue
<input v-model="captcha" class="export__input" placeholder="请输入验证码" />
```

因此它不会出现在动作清单里。模型既看不到它，也不能填它 —— 这就是「未注册不兜底」。
`export_submit` 之所以能被模型调用，是因为它是**发起接力**的入口，不是替人执行验证码。

### 6. 超时配置

| 层级 | 配置 |
| --- | --- |
| 单个动作 | `handoff: { timeout: 120_000 }` |
| 应用默认 | `createPling({ agent: { handoffTimeoutMs: 120_000 } })` 或 `createAgentRuntime({ handoffTimeoutMs })` |
| 框架默认 | `DEFAULT_HANDOFF_TIMEOUT = 300_000`（5 分钟） |

单个动作的 `timeout` 优先。

---

## API 参考

### `v-tool` 的 `handoff`

| 取值 | 说明 |
| --- | --- |
| `true` | 用 `desc` 作为给人看的原因 |
| `string` | 原因文本 |
| `{ reason?, expect?, timeout? }` | 完整写法；`reason` 省略时用 `desc` |

`HandoffSpec`（core）：

```ts
interface HandoffSpec {
  reason: string;
  expect?: Expectation;   // { desc?, check, timeout? }
  timeout?: number;       // ms，默认 300_000
}
```

### `@plingjs/agent`

| 导出 | 说明 |
| --- | --- |
| `createHandoffQueue(options?)` | UI 用的接力队列 |
| `HandoffQueue.current()` | 当前待接管请求（没有则 `null`） |
| `HandoffQueue.reply(done)` | 用户点了「我已完成 / 取消」；返回是否消费掉 |
| `HandoffQueue.clear()` | 按取消收尾（清空会话 / 卸载面板时用） |
| `HandoffQueue.onChange(fn)` | 订阅待接管状态变化 |
| `createAgentRuntime({ handoff?, handoffTimeoutMs?, onHandoff? })` | 内置队列；`runtime.handoffs` 可直接用 |
| `createAgentLoop({ handoff })` | 自定义通道（同构 / 远端拓扑） |
| `session.handoff(request)` | 程序化发起一次接力（不依赖页面动作） |

### 错误码

| 码 | 含义 |
| --- | --- |
| `HANDOFF_FAILED` | 没有通道；或用户说完成了但 `expect` 不成立 |
| `HANDOFF_CANCELLED` | 用户取消 |
| `HANDOFF_TIMEOUT` | 等待超时 |

---

## 验证

```bash
pnpm --filter @plingjs/case-027-vue-handoff test
pnpm --filter @plingjs/case-027-vue-handoff typecheck
```

`test/handoff.test.ts` 钉住两条：

1. 动作清单：只有流程入口；`export_submit` 在面板打开后才出现并带 handoff；
   验证码输入框永远不在清单里。
2. 端到端：脚本模型调用 `export_todos` → 框架打开面板 → 停在 `export_submit` →
   人输入 `7K3P` 并点确认 → 点「我已完成」→ 模型拿到带 `handoff` 与 `expect` 的回执继续。

真模型（默认跳过）：

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-027-vue-handoff test real-model
```

---

## 已知限制

- **同一时刻只有一个待接管请求**：循环本身是串行的，不会并行弹两个接力条；
- **内容遮蔽仍靠业务**：框架不会自动把验证码 / 敏感信息从页面隐藏，也不会阻止模型读截图
  （本版没有视觉输入）；验证码本身不要写进 `v-record` / `useAgentState`；
- **本案例只处理本页动作**：跨标签页或跨设备的接力需要宿主自己的传输通道；`session.handoff`
  提供的是当前会话内的人工接管边界；
- **取消 / 超时后不会自动重试**：错误信息明确要求先问用户，避免反复触发；
- **没有倒计时 UI**：超时逻辑已测，面板暂不显示剩余时间；
- **`expect` 只能验框架看得到的东西**：导出结果没暴露到页面状态时，判据写不出来（先补暴露）。
