# 跨标签页任务分叉

> 跟随是默认，接管要用户说，fork 是另一条任务。

## 1. 介绍

跨标签页任务驻留（067）解决了两个问题：

- 检查点：任务做到哪；
- 执行租约：现在谁有权继续。

但用户经常遇到的并不是「我想抢走原任务」，而是「我想基于当前进度试另一个方案」。
如果只能接管，原任务会被迫停下；如果直接允许 follower 写回，又会破坏「同一任务只有一个 owner」。

fork（分叉）解决第三种选择：

| 动作 | 任务身份 | 原任务 |
| --- | --- | --- |
| 跟随 | 相同 | 只读，不写入 |
| 接管 | 相同 | 旧 owner 失权并停止 |
| 分叉 | **新** | 继续由原 owner 负责，完全不受影响 |

本案例的业务页面是普通原生 DOM + 本地数组 Todo；框架代码仍在 `packages/`。

## 2. 快速开始

```bash
pnpm --filter @plingjs/case-068-cross-tab-fork dev
```

打开 Vite 输出的 `/demo/` 地址，然后：

1. 在标签页 A 发一个多步任务，让执行时间足够长；
2. 复制同一地址到标签页 B；
3. B 打开助手浮窗 →「任务」→ 对 A 的任务点「跟随」；
4. 在 B 的对话输入框直接输入新目标并发送；
5. 观察 B 的检查点提示出现「从 … 分叉」，任务列表出现两条任务；
6. 回到 A，原任务仍在执行，没有失权提示。

也可以不输入文字，直接在任务行点「分叉」：复制当前任务作为起点，再回到对话补充新指令。

## 3. 详细功能

### 3.1 follower 直接发送 = 自动分叉

进行中的任务被 B 跟随后，B 的输入框仍然可用，但语义已经明确写在提示里：

```text
输入新目标，分叉出新任务（不影响原任务）…
```

B 点发送时，`session.send()` 会在真正执行前创建一个新任务：

- 新 `sessionId`；
- 新 `ownerId / leaseId`；
- 新目标的 `goal`（就是用户刚输入的内容）；
- 复制源任务的有界消息、摘要与事件；
- 摘要和事件里记一条「从 … 分叉」的来源说明；
- 页面身份换成 B 当前的页面。

源任务不参与 `claim`，因此 A 的租约、revision 和正在跑的动作都不会被碰。

### 3.2 任务列表里的「分叉」

任务行新增「分叉」按钮。它适用于：

- 当前正在跟随的任务；
- 其他标签页的任务；
- 已经完成的历史任务。

点击后：

1. 复制源检查点；
2. 若省略 `goal`，沿用源任务目标；
3. 本页成为新任务 owner；
4. 浮窗切回「对话」，可以直接输入下一步。

如果本页原本是另一条任务的 owner，点「分叉」会先停止本页当前循环并释放旧租约。
这是「本页换一个任务」的正常语义；源任务自身仍然不动。

### 3.3 源任务的隔离保证

分叉不执行以下任何操作：

- 不 `claim` 源任务；
- 不 `release` 源任务租约；
- 不修改源任务的 revision、goal、messages、events；
- 不清空源任务的审批 / 人工接力队列。

因此源任务可以继续执行到 `final`，旧 owner 不会收到失权通知。

### 3.4 fork 与 completed

已完成的源任务可以 fork。新任务从完成后的历史继续，但状态重置为 `active`。
这适合「基于上次结果换一个方案再试」；它不是把旧任务续写成新业务任务。

## 4. API

### 4.1 显式 fork

```ts
const forkedId = await runtime.continuity.fork(sourceSessionId, {
  goal: "只处理今天到期的待办", // 可省略；省略时沿用源目标
});
```

返回新任务的 `sessionId`。调用成功后：

```ts
runtime.continuity.sessionId === forkedId;
runtime.continuity.role === "owner";
runtime.continuity.completed === false;
```

### 4.2 follower 自动 fork

```ts
await runtime.continuity.follow(sourceSessionId);
await runtime.session.send("只处理今天到期的待办");
runtime.continuity.sessionId !== sourceSessionId;
```

`send()` 内部把输入作为新任务 `goal`，复制源检查点，然后正常跑循环。

### 4.3 状态与事件

分叉完成后会产生一条 `notice`：

```ts
{
  type: "notice",
  text: "本任务从 task_xxx 分叉；原任务独立继续，不受本任务影响。"
}
```

浮窗的「任务」页签会自动刷新；两条任务都带自己的状态标签。

### 4.4 配置

fork 复用 `scope: "browser"` 的配置，没有额外开关：

```ts
continuity: {
  scope: "browser",
  leaseTtlMs: 30_000,
  takeover: "manual",
  maxTasks: 20,
  ttlMs: 2 * 60 * 60 * 1000,
}
```

`takeover: "off"` 只关闭「接管」，不影响 fork：分叉永远是新任务，不会替换任何 owner。

## 5. 原理

### 5.1 数据路径

```text
B 输入新目标
  → session.send()
  → 发现 role=follower 且源任务未完成
  → authority.read(sourceId)          只读取源信封
  → 修剪 / 修复 tool 配对 / 替换页面身份
  → authority.create(newEnvelope)     新的 sessionId + 新租约
  → applyEnvelope(newEnvelope)        恢复历史，role=owner
  → loop.run(用户输入)                在 B 自己的页面执行
```

`authority.read()` 与 `authority.create()` 是两次独立操作，不存在「修改源任务」的中间态。
即使源 owner 同时写入，新任务拿到的只是它读取那一刻的一份有界快照。

### 5.2 为什么不能复用源 sessionId

同一个 `sessionId` 只允许一个 owner。若 fork 复用该 id，就必须替换租约；
这已经在语义上变成 takeover，会让源 owner 停下。fork 必须分配新 id，才能让两条任务独立演进。

### 5.3 为什么不直接复制正在执行的 tool call

复制的是检查点历史，不复制内存中的执行状态和 DOM 引用。若源任务正好停在一次动作中间，
新任务只拿到已经持久化的历史；旧页面上的元素目标、滚动位置、审批和人工接力都不会被认为仍然有效。
新任务的第一条规则仍是：**先观察当前页面，再决定下一步**。

## 6. 测试

```bash
pnpm --filter @plingjs/case-068-cross-tab-fork test
pnpm --filter @plingjs/case-068-cross-tab-fork typecheck
pnpm --filter @plingjs/agent exec vitest run test/cross-tab.test.ts
```

覆盖：

- follower 输入新目标会自动 fork；
- fork 不改变源任务 revision / ownerId / leaseId / goal / status；
- 源 owner 在 fork 后仍能正常完成；
- 显式 `fork()` 会复制源历史与目标；
- 任务列表「分叉」按钮生成新任务并回到对话。

## 7. 已知限制

- 只支持同 origin；跨设备 fork 仍需要宿主后端实现 `ContinuityAuthority`。
- 分叉是「当时快照」：源任务之后产生的新历史不会自动合并进来。
- 不恢复 DOM、动作引用、滚动位置、审批、人工接力或敏感真值。
- 不自动把两条任务的结果合并；需要业务或用户自己决定后续。
- 任务列表来自浏览器本地存储；清理站点数据会一起消失。
