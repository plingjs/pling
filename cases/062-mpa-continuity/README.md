# 062 · MPA 会话连续性

两个**真实整页导航**的 document（列表页 → 详情页）之间，接上同一个 agent 任务。

```bash
pnpm --filter @plingjs/case-062-mpa-continuity dev
# http://127.0.0.1:5173/demo/（以 Vite 输出为准）
```

验证方式：

1. 打开列表页，让助手「打开 ACME 的详情页，把回访备注写成「客户确认周五回电」并保存」。
2. agent 点击「查看详情」后浏览器真的整页跳转；详情页会自动接上原任务并继续填写、保存。
3. 任务完成后约 500ms，页面自动返回列表页；检查点已是 `done`，不会再次续跑或跳转。
4. 新标签页打开详情页：没有恢复行为（`sessionStorage` 天然隔离）。

两个页面共用一份配置：

```ts
continuity: {
  resume: "auto",       // 新页面自动继续
  returnOnDone: true,   // 完成后回到任务开始页
}
```

不想自动执行时把 `resume` 改回默认的 `"ask"`；`returnOnDone` 可以单独保留。

教程：[`docs/TUTORIAL.md`](./docs/TUTORIAL.md)
