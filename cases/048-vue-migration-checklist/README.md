# 048 · 存量 Vue 迁移清单

这个案例用来验证一条最小、可复制的存量项目接入路径：**业务函数不重写，也不要求引入 Pinia / Vuex**。页面只是一个普通 Vue 工单列表，开发者只做三件事：

1. 在应用入口安装 `pling.plugin`；
2. 在页面放一个 `<AgentDock />`；
3. 给希望开放给 Agent 的控件加 `v-tool`。

搜索框、筛选按钮和每行「关闭工单」都有声明；右上角的「导出全部工单」故意不声明，用来验证 Pling 不会从 DOM 兜底，也用来演示覆盖率诊断。

## 跑起来

```bash
pnpm --filter @plingjs/case-048-vue-migration-checklist dev
```

打开 `http://localhost:5205/demo/`。需要真模型时，把 `.env.example` 复制成 `.env.local` 并填值；不填也能看到页面和覆盖率诊断。

> 仓库内案例直接消费 `@plingjs/vue` 源码，样式由 Vite 从 SFC 注入。安装 npm 发布包的项目按教程引入一次 `@plingjs/vue/style.css`。

## 手动验证

| 做什么 | 预期 |
| --- | --- |
| 说「筛选待处理工单，再搜索发票」 | 先点筛选，再把关键词填进搜索框，列表只剩 T-1003 |
| 说「关闭工单 T-1001」 | T-1001 变成已关闭，未关闭计数减少 |
| 让 Agent 操作「导出全部工单」 | 它找不到这个能力；按钮仍可人工点击 |
| 在控制台执行 `pling.inspectCoverage()` | `missing` 为 1，目标包含 `button#export_tickets` |

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)；通用存量项目迁移指南见[文档站](/guide/migration)。
