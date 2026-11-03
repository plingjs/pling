# 067 · 跨标签页任务驻留

同一个 Todo 页面开两个标签页：A 发起任务，B 能发现它、只读跟随，或**手动接管**。
同一任务同一时刻只有一个执行者；A 一旦失权就立即停止，不再写检查点、不再发动作。

```bash
pnpm --filter @plingjs/case-067-cross-tab-continuity dev
# http://localhost:5173/demo/（以 Vite 输出为准）
```

验证方式：

1. 两个标签页都打开本页。
2. 在 A 的助手浮窗里发一个多步任务，例如「新增 20 条待办，每条单独提交」。
3. 在 B 的浮窗切到「任务」，能看到 A 的任务与「另一个页面 / 设备执行中」。
4. B 点「跟随」：对话记录接上；B 不会取得原任务的执行权。若直接在 B 输入新目标，
   框架会创建一条独立的分叉任务（见 068），不会改写 A 的任务。
5. B 点「接管」：A 立即出现「已失去任务执行权」并停下；B 成为 owner，可以继续操作**B 页面自己的**元素。
6. B 继续发一条指令，动作走 B 自己的 registry / executor，检查点继续写回同一个任务。

接线只有一处：

```ts
continuity: {
  scope: "browser",
  leaseTtlMs: 30_000,
  takeover: "manual",
}
```

它不会恢复 DOM、动作引用、审批、人工接力或敏感真值；新 owner 必须重新观察当前页面。

教程：[`docs/TUTORIAL.md`](./docs/TUTORIAL.md)
