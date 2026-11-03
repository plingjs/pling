# 人工接力：把某一步交还给人（`handoff`）

> 一句话：**确认是「人来批」，接力是「人来做」。**验证码、滑块、本人复核这类步骤，
> 在 `v-tool` 上写 `handoff`，agent 会停下来请用户接管；用户完成后框架再用 `expect` 验收。

## 它解决什么问题

真实业务里总有一些步骤，agent 不能做、也不该假装能做：

| 场景 | 为什么不能交给 agent |
| --- | --- |
| 图形验证码 / 短信验证码 | 本来就用来证明「是本人」 |
| 滑块 / 点选 / 人脸识别 | 需要真人交互与摄像头 |
| U 盾 / 证书签名 | 需要实体密钥与本人确认 |
| 合规复核 | 业务要求「本人看过并确认」 |

这些步骤不适合用确认闸门解决：人点「批准」只表示**允许 agent 去做**，
并不表示验证码已经输入、本人已经核对。继续让 agent 模拟点击，只会产生假成功。

`handoff` 把语义改清楚：

| | 确认（approval） | 接力（handoff） |
| --- | --- | --- |
| 人在回答什么 | 允许 agent 做吗？ | 用户做完了吗？ |
| 谁动手 | agent | **人** |
| 面板按钮 | 批准本次 / 拒绝 | 我已完成 / 取消 |
| 框架验收 | 动作执行结果 | 用户完成后的 `expect` |

## 打开它

在需要人做的那一步写 `handoff`：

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

三种简写：

```ts
handoff: true                    // 原因用 desc
handoff: '请本人输入验证码'       // 直接给原因
handoff: { reason, expect, timeout }   // 完整写法
```

| 字段 | 说明 | 默认 |
| --- | --- | --- |
| `reason` | 面板上原样给用户看的原因 | `desc` |
| `steps` | 分步指引（S17）：每步一句人话，可指定高亮目标 | —— |
| `expect` | 用户点「我已完成」后，用来确认结果真的发生 | ——（强烈建议写） |
| `timeout` | 最多等用户多久（ms） | `300000`（5 分钟） |

关键语义：

- **`run` 不会执行**：这一步由用户亲手做，框架只等待和验收；
- **不再叠加确认**：用户亲手完成本身就是批准，不会再先弹一次「批准本次」；
- **没有接力通道就失败**：返回 `HANDOFF_FAILED`，框架不会偷偷替用户模拟点击。

::: warning 验证码输入框不要注册成动作
只把「发起接力」的那个按钮声明为 `handoff`。验证码输入框本身不写 `v-tool` ——
未注册不兜底，agent 看不到也填不了它。把人的输入暴露给模型，既没必要，也不安全。
:::

## 分步指引（S17）

如果人要做的不止一步，只给一句「请完成」仍会让用户迷路。给 `handoff` 加 `steps`，
框架会在聊天窗显示进度，并让存在感光圈跟随当前步骤：

```vue
<button
  type="button"
  @click="openPicker"
  v-tool="{
    id: 'upload_attachment',
    desc: '上传附件（需要用户自己选择文件）',
    handoff: {
      reason: '请按两步完成附件上传',
      steps: [
        { text: '点击高亮的「上传附件」，选择文件', highlight: 'upload_attachment' },
        { text: '确认文件名和大小无误', highlight: 'attachment_name' },
      ],
      expect: { desc: '附件已经选好', check: () => attachment.value !== null },
    },
  }"
>上传附件</button>
```

步骤也可以先写字符串，`v-tool` 会归一化成 `{ text }`：

```ts
steps: ['打开设置面板', '把时区改成 Asia/Shanghai']
```

| 字段 | 说明 |
| --- | --- |
| `text` | 这一步让用户做什么；空字符串会被过滤 |
| `highlight` | 要圈出的目标 id；省略时圈发起接力的动作本身 |

`highlight` 先找 `v-guide-target`，再找同名动作。两步都找不到时，这一步不高亮；
不会因为写错 id 就扩大到整块区域。

### 圈一个不是动作的地方：`v-guide-target`

验证码输入框不应该让 agent 填，但用户需要知道往哪填。把它标成**只用于高亮**的目标：

```vue
<input v-model="captcha" v-guide-target="'export_captcha'" />
```

```ts
handoff: {
  reason: '请本人完成导出确认',
  steps: [
    { text: '输入验证码 7K3P', highlight: 'export_captcha' },
    { text: '点击「确认导出」', highlight: 'export_submit' },
  ],
  expect: { desc: '导出结果已经生成', check: () => exported.value !== null },
}
```

`v-guide-target` 不产生动作、不进快照、不暴露输入值，也不扩大 agent 的权限。
同一个 id 在一个应用里只能声明一次；重复会报 `DUPLICATE_GUIDE_TARGET`。

### 用户看到什么

```text
请你完成第 1 / 2 步
1. 输入验证码 7K3P
2. 点击「确认导出」

跟着页面上的光圈操作；这一步完成后点「下一步」。
[上一步] [下一步] [取消]
```

「上一步 / 下一步」只切换讲解位置，不会完成业务操作。到最后一步，按钮才变成「我已完成」；
框架仍然只在这一刻执行 `expect`。

### 自定义接力 UI

内置的 `<AgentDock>` 已经接好。自建界面时，读取并移动当前步骤：

```ts
runtime.handoffs.onChange(() => {
  const pending = runtime.handoffs.current();
  if (!pending) return;
  renderSteps(pending.request.steps, pending.step);
});

runtime.handoffs.nextStep();
runtime.handoffs.previousStep();
runtime.handoffs.moveStep(delta);
```

`step` 是 0 起的 UI 状态。完成仍然只有一条路径：`reply(true)` + `expect`。

::: tip 不要混淆两个 `steps`
`handoff.steps` 是**给人看的步骤**；`v-tool.steps` 是**给 agent 执行的复合动作**。
有 `handoff` 时动作本身不会执行，因此不要把人工指引写成复合动作。
:::

## 放进复合动作

通常「需要人做的那一步」只是整个业务操作中的一段。把流程写成 `steps`，
`handoff` 写在**那一步**的动作上：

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

模型仍然只看到一个工具 `export_todos`。框架执行第 1 步打开面板，
到第 2 步发现 `handoff`，于是停下；用户完成后流程继续。

::: tip 不要把 handoff 写在整条流程上
写在 `steps` 所在的动作上，表示「整条流程都由人完成」，内部步骤不会执行
（开发期会告警）。正确位置是需要人做的那个动作。
:::

## 用户看到什么

聊天窗出现接管条：

```text
请你接管这一步  export_submit
请本人输入图形验证码，然后点击「确认导出」
请在页面上亲自完成，然后点「我已完成」。agent 会等你。
[我已完成] [取消]
```

事件流里能看到完整生命周期：

```ts
{ type: 'handoff', id: 'export_submit', status: 'requested', reason: '…' }
{ type: 'handoff', id: 'export_submit', status: 'completed', reason: '…' }
```

「最近操作」里，同一步会从「等待人工：…」变成「人工步骤已完成」；
如果是流程，逐步账本里会标 `export_submit（人工）✓`。

## 三种结局，全部 fail-closed

| 用户操作 | 执行结果 |
| --- | --- |
| 点「我已完成」，`expect` 成立 | 成功：回执带 `handoff: { reason, actor: "user" }` 与 `expect` 读数 |
| 点「我已完成」，`expect` 不成立 | `HANDOFF_FAILED`：用户说完成了，但事情没成 |
| 点「取消」 | `HANDOFF_CANCELLED` |
| 等待超时 | `HANDOFF_TIMEOUT` |
| 应用没有接力通道 | `HANDOFF_FAILED` |

失败信息都要求模型**先问用户**，不要重复触发同一个接力动作，更不要猜验证码。
框架的系统提示里也有一条同样的规则。

## 为什么一定要写 `expect`

「我已完成」是用户的主观宣告，不等于业务真的完成。例如：

- 用户输了验证码，但点确认时网络失败；
- 用户以为提交了，其实表单还有必填项；
- 用户点错按钮，关闭了弹窗。

没有 `expect`，框架只能相信这句话，模型也会按「已经导出」继续回答。
有了 `expect`，框架会等一个客观判据成立；不成立就如实返回 `HANDOFF_FAILED`。

```ts
expect: {
  desc: '导出结果已经生成',
  check: () => todos.exported.value !== null,
  timeout: 3000,
}
```

判据读业务状态，不要猜 DOM。更多见[期望与等待](/guide/expectations)。

## 超时配置

| 层级 | 写法 |
| --- | --- |
| 单个动作 | `handoff: { timeout: 120_000 }` |
| 应用默认 | `createPling({ agent: { handoffTimeoutMs: 120_000 } })` |
| 运行时 | `createAgentRuntime({ handoffTimeoutMs })` |
| 框架默认 | `DEFAULT_HANDOFF_TIMEOUT = 300_000` |

单个动作的 `timeout` 优先。

## 自己接一套 UI

`<AgentDock>` 已经内置接力队列。用自己的界面时：

```ts
import { createAgentRuntime } from "@plingjs/agent";

const runtime = createAgentRuntime({ registry, config });
runtime.handoffs.onChange(() => {
  const pending = runtime.handoffs.current();
  // pending.request = { id, description, reason, args, kind, timeout }
  renderBanner(pending);
});

// 用户点按钮：
runtime.handoffs.reply(true);   // 我已完成
runtime.handoffs.reply(false);  // 取消
```

也可以不用页面动作，由代码直接发起：

```ts
const decision = await runtime.session.handoff({
  id: 'verify_identity',
  description: '本人身份复核',
  reason: '请完成短信验证码',
  args: {},
  kind: 'write',
  timeout: 120_000,
});
// decision: 'done' | 'cancelled' | 'timeout'
```

## 和确认闸门怎么选

| 你要表达的意思 | 用哪个 |
| --- | --- |
| 「这个操作危险，先问我一句」 | `kind: 'danger'` 或 `confirm: true` |
| 「这一步必须人亲手完成」 | `handoff` |
| 「人做完了，但要确认真的成功」 | `handoff.expect` |
| 「异步动作等结果」 | 普通 `expect`（[期望与等待](/guide/expectations)） |

## 已知限制

- **同一时刻只有一个待接管请求**：会话循环是串行的；
- **框架不隐藏敏感信息**：验证码不要写进 `v-record` / `useAgentState`，也不要交给模型；
- **跨设备 / 扫码接力未内置**：可用 `session.handoff()` 接自己的远端通道；
- **取消 / 超时不会自动重试**：这是刻意的，避免反复触发；
- **没有倒计时 UI**：超时逻辑有测试，面板暂不显示剩余时间；
- **`expect` 只能验暴露出来的状态**：判据读不到的东西，框架也验不了。

## 完整案例

`cases/040-vue-guided-handoff`：完整版 Todo + 两处分步人工接力（附件上传 / 导出验证码）。

```bash
cp .env.example .env.local
pnpm --filter @plingjs/case-040-vue-guided-handoff dev
```

输入「上传附件」：光圈先圈上传按钮，选好文件后「下一步」圈文件名；
输入「导出待办」：光圈先圈验证码输入框，再圈「确认导出」。
教程：`cases/040-vue-guided-handoff/docs/TUTORIAL.md`；单步接力的原始案例是
`cases/027-vue-handoff`。
