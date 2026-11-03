# 032 · Vue 交互声明覆盖率

这个案例给存量 Vue 页面加一份**只读诊断**：扫描页面里可操作的控件，列出有 `v-tool` 声明、由原生控件自动派生、落在容器级声明下，以及完全未声明的控件。

它不会把未声明控件注册成 Agent 动作。报告用于迁移检查和开发期排错；是否真正覆盖业务意图，仍要由开发者核对。

## 跑起来

```bash
pnpm --filter @plingjs/case-032-vue-coverage dev
```

打开 `http://localhost:5193/demo/`，展开「开发者诊断：交互元素声明覆盖率」。样例故意保留一个未声明按钮和一个未声明输入框，报告会显示它们；点「重新扫描」可重新读取当前路由的 DOM。

## 自动验证

```bash
pnpm --filter @plingjs/vue test
pnpm --filter @plingjs/case-032-vue-coverage test
pnpm --filter @plingjs/case-032-vue-coverage typecheck
```

适配器测试覆盖四种状态、忽略规则和空扫描；案例测试验证诊断不会注册动作，并且路由切换后会扫描当前页面。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
