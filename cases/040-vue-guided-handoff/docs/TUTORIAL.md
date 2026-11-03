# 分步人工引导

> 目标读者：已经给页面接入 Pling，正在处理「验证码 / 上传 / 本人复核」等人工步骤的前端工程师。
> 本教程按 Vue 文档的节奏展开：介绍 → 快速上手 → 详细功能 → API → 原理 → 已知限制。

---

## 介绍

### 从「请接管」到「跟着我走」

最初的单步 `handoff` 解决了**谁来做**：验证码、滑块、上传文件这些步骤交还给人，
agent 停下来等待，最后用 `expect` 验收。

但真实页面往往不只一步：

```text
请完成附件上传
```

用户仍然要自己猜：先点哪里？选完文件后还要做什么？「我已完成」到底在确认什么？

分步接力把它改成：

```text
请你完成第 1 / 2 步
1. 点击高亮的「上传附件」，选择要上传的文件
2. 确认文件名和大小无误，然后点「我已完成」

[下一步] [取消]
```

同时，页面上的存在感光圈会跟着当前步骤移动。用户不用在聊天文字和页面之间反复找目标。

### 两个 `steps`，不要混淆

Pling 里有两个同名概念，含义完全不同：

| 写在哪 | 含义 | 谁执行 |
| --- | --- | --- |
| `v-tool.steps` | **复合动作**：对模型是一个 tool，框架内部按顺序执行多个已注册动作 | agent |
| `handoff.steps` | **人工指引**：给人看的步骤、进度与高亮，不产生动作 | 用户 |

本案例讲的是后者。二者可以在业务上相邻出现，但不要写到同一个声明里：
`handoff` 存在时，动作本身不会执行，`v-tool.steps` 也不会跑。

### 设计原则

- **步骤只是提示**：不新增动作，不替用户点击，也不改变权限；
- **目标可以不是动作**：验证码输入框不应该被 agent 填写，但仍需要被圈出来；
- **验收仍然只有一处**：所有步骤结束后统一用 `handoff.expect` 判断是否真的完成；
- **默认零配置**：不写 `steps` 时保持单步接力行为。

---

## 快速上手

```bash
pnpm install
cp .env.example .env.local       # 填 VITE_AGENT_*；改完重启 dev server
pnpm --filter @plingjs/case-040-vue-guided-handoff dev
```

打开 `/demo/`，点右下角「Todo 助手」，试两句：

1. `上传附件`：两步指引，光圈先落在上传按钮，再落到文件名；
2. `导出待办`：先圈验证码输入框，再圈「确认导出」。

业务接入仍然只有原来的两行：

```ts
// demo/main.ts
const pling = createPling();
createApp(App).use(pling.plugin).mount("#app");
```

```vue
<AgentDock title="Todo 助手" :quick="['上传附件', '导出待办']" />
```

---

## 详细功能

### 1. 给 `handoff` 加步骤

```vue
<button
  type="button"
  @click="openPicker"
  v-tool="{
    id: 'upload_attachment',
    desc: '给当前待办上传一个附件（需要用户自己选择文件）',
    kind: 'write',
    handoff: {
      reason: '请按两步完成附件上传',
      steps: [
        { text: '点击高亮的「上传附件」，选择要上传的文件', highlight: 'upload_attachment' },
        { text: '确认文件名和大小无误，然后点「我已完成」', highlight: 'attachment_name' },
      ],
      expect: {
        desc: '附件已经选好',
        check: () => todos.attachment.value !== null,
        timeout: 3000,
      },
    },
  }"
>
  上传附件
</button>
```

`steps` 也可以直接写字符串，`v-tool` 会归一化成 `{ text }`：

```ts
steps: ['打开设置面板', '把时区改成 Asia/Shanghai']
```

空字符串会被过滤；没有有效步骤时退回单步接力。

### 2. 每一步圈哪个元素

`highlight` 的解析顺序是：

1. 先找 `v-guide-target` 声明的同名目标；
2. 再找同 id 的已注册动作；
3. 都没有时，当前步骤不高亮任何新元素。

省略 `highlight` 时，高亮发起接力动作自己的元素。

```ts
steps: [
  { text: '先点上传按钮', highlight: 'upload_attachment' }, // 已注册动作
  { text: '确认文件名', highlight: 'attachment_name' },      // 纯展示元素
]
```

切换步骤时，上一步的高亮会收回，当前步骤重新高亮；接力结束（完成 / 取消 / 超时）后全部收回。

### 3. `v-guide-target`：只给眼睛看，不给 agent 操作

验证码输入框是典型例子。它不应该注册成动作：

```vue
<input v-model="captcha" />
```

但用户需要知道往哪填。给它一个只用于高亮的 id：

```vue
<input v-model="captcha" v-guide-target="'export_captcha'" />
```

```ts
steps: [
  { text: '输入验证码 7K3P', highlight: 'export_captcha' },
  { text: '点击「确认导出」', highlight: 'export_submit' },
]
```

要记住三条边界：

- 不产生动作，模型的动作清单里没有它；
- 不进快照，不暴露输入值；
- 不绕过权限，agent 仍然不能填它。

同一个 `v-guide-target` id 在一个应用里只能有一个；重复声明会报
`DUPLICATE_GUIDE_TARGET`，并在开发期告警。

### 4. 面板进度与按钮

内置的 `<AgentChat>` / `<AgentDock>` 会显示：

- 标题「请你完成第 N / M 步」；
- 当前步骤加粗、前序步骤划线、后续步骤灰色；
- 「上一步」/「下一步」只切换讲解步骤；
- 最后一步才把按钮换成「我已完成」；
- 「取消」随时结束接力。

「上一步 / 下一步」不会自动完成步骤，也不会改变业务状态。真正的完成仍然只有一次：
用户点「我已完成」，框架执行 `handoff.expect`。

### 5. 和 `expect` 的关系

分步指引不改变 fail-closed 语义：

| 用户操作 | 结果 |
| --- | --- |
| 最后一步点「我已完成」，`expect` 成立 | 成功，agent 继续 |
| 点「我已完成」，`expect` 不成立 | `HANDOFF_FAILED` |
| 点「取消」 | `HANDOFF_CANCELLED` |
| 等待超时 | `HANDOFF_TIMEOUT` |
| 应用没有接力通道 | `HANDOFF_FAILED` |

框架不知道用户是否真的完成了中间的每一步；它只相信最终的客观判据。这样既不需要为每一步
写校验，也不会把「点过下一步」误当成「业务已经成功」。

---

## API 参考

### `HandoffSpec`

```ts
interface HandoffSpec {
  reason: string;
  steps?: readonly HandoffStep[];
  expect?: Expectation;
  timeout?: number;
}

interface HandoffStep {
  text: string;
  highlight?: string;
}
```

### `v-tool.handoff`

```ts
handoff?: boolean | string | {
  reason?: string;
  steps?: readonly (string | HandoffStep)[];
  expect?: Expectation;
  timeout?: number;
};
```

`v-tool` 层允许步骤写成字符串；`@plingjs/core` 的执行器只接收 `HandoffStep`。

### `HandoffRequest`

```ts
interface HandoffRequest {
  id: string;
  description: string;
  reason: string;
  args: Record<string, unknown>;
  kind: Kind;
  timeout: number;
  steps?: readonly HandoffStep[];
  onStep?(index: number): void;
}
```

`onStep` 是适配器与执行器之间的视觉协作：队列切换步骤时调用它，执行器据此移动高亮。

### `HandoffQueue`

```ts
interface PendingHandoff {
  request: HandoffRequest;
  createdAt: number;
  step: number; // 0 起；没有 steps 时恒为 0
}

runtime.handoffs.current();       // 当前请求
runtime.handoffs.nextStep();      // 下一步；已在最后一步返回 false
runtime.handoffs.previousStep();  // 上一步；已在第一步返回 false
runtime.handoffs.moveStep(delta); // 任意步数，内部夹到 [0, total - 1]
runtime.handoffs.reply(true);     // 我已完成
runtime.handoffs.reply(false);    // 取消
```

自定义 UI 只需要：

```ts
runtime.handoffs.onChange(() => {
  const pending = runtime.handoffs.current();
  renderSteps(pending?.request.steps, pending?.step ?? 0);
});
```

### `v-guide-target`

```vue
<div v-guide-target="'target_id'">…</div>
```

值必须是非空字符串；卸载时自动注销。它只注册视觉目标，不进入动作清单。

### `@plingjs/core`

适配器作者可以直接使用：

```ts
registry.declareGuideTarget(id, { presence(state) { /* … */ } });
registry.markGuideTarget(id, 'waiting');
registry.markGuideTarget(id, 'idle');
```

`declareGuideTarget` 返回注销函数；重复 id 抛 `DUPLICATE_GUIDE_TARGET`。

---

## 原理

一次分步接力经过四层：

```text
业务 v-tool.handoff.steps
        │
        ▼
core 执行器 ── 建 HandoffRequest(steps, onStep)
        │                 │
        │                 └─ 逐步 markGuideTarget(target, waiting/idle)
        ▼
agent HandoffQueue ── current().step / nextStep() / previousStep()
        │
        ▼
Vue AgentChat 渲染进度；AgentDock 把按钮事件接回队列
```

关键点：

1. **步骤留在浏览器内**：`HandoffRequest` 只在接力通道里流转，不需要发给模型；
2. **core 不认识 DOM**：它只调用 `GuideTarget.presence(state)`，由适配器决定怎么画；
3. **Vue 指令负责目标解析**：`v-guide-target` 把元素登记到注册表，执行器先查它，再回退到动作；
4. **队列只改讲解位置**：`step` 是 UI 状态，不是业务状态；完成仍走原来的 `reply(true)` + `expect`；
5. **结束时统一熄灭**：执行器的 `finally` 会收回当前引导目标，取消 / 超时也不会留下光圈。

---

## 手动验证

### 上传附件

1. 输入「上传附件」；
2. 应看到「第 1 / 2 步」，上传按钮有光圈；
3. 点上传按钮，选一个小于 10MB 的文件；
4. 点「下一步」，光圈应移动到文件名；
5. 点「我已完成」，agent 应继续，附件仍在页面上。

### 导出待办

1. 输入「导出待办」；
2. 应看到「第 1 / 2 步」，光圈在验证码输入框；
3. 输入 `7K3P`，点「下一步」，光圈移动到「确认导出」；
4. 点「确认导出」，再点「我已完成」；
5. 页面应显示导出结果，agent 继续回答。

### 失败路径

1. 发起「上传附件」，不选文件，直接点「下一步」；
2. 点「我已完成」；
3. 应得到人工接力失败（`HANDOFF_FAILED`），不会出现假成功。

---

## 已知限制

- **不逐步验收**：中间步骤是否真的做过，框架不知道，只验收最终 `expect`；
- **不会自动推进**：页面事件不会替用户点「下一步」，避免「操作完成」和「讲解完成」两套状态互相打架；
- **每步只圈一个目标**：需要同时强调多个元素时，后续可以扩展为数组；
- **没有跨文档坐标换算**：iframe / Shadow DOM 的高亮仍受存在感现有边界限制；
- **步骤只是数据**：不要用 `steps` 代替权限、校验或业务状态机；
- **只内置一套步骤 UI**：自定义界面可直接使用 `HandoffQueue`，但需要自己渲染进度。
