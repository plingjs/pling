# 002 · Vue 触发保真度实验

> 由 `cases/001-m1-core-vue` 复制而来（copy-forward）。
> 目标：用**证据**回答——「用 JS 可靠触发 Vue 里的交互，哪条路有效？」

## 三种触发路径

- **DOM 模拟**：原生 setter 赋值 + 派发 `input` / `change` / `keydown`（假装用户）
- **注入行为**：开发者把 handler / setter 交给框架，框架直接调用
- **组件方法**：调用组件 `defineExpose` 暴露的方法

## 实验结果（`pnpm test` 会打印这张表）

| 场景 | DOM 模拟 | 注入行为 | 组件方法 |
| --- | --- | --- | --- |
| 原生 `<input v-model>` | ✅ | ✅ | — |
| 原生 `<button @click>` | ✅ | ✅ | — |
| 自定义输入组件（失焦才提交） | ❌ | ✅ | — |
| 自定义下拉（非原生 select） | ❌ | ✅ | ✅ |
| 回车提交（`@keydown.enter`） | ✅ | ✅ | — |
| 状态在独立 store 里 | ❌ | ✅ | — |
| contenteditable 备注 | ✅ | ✅ | — |

## 结论

1. **DOM 模拟只对「原生元素 + 直接绑定」可靠**；跨过组件边界、或状态活在 store/框架里就失效。
2. **注入行为是唯一 100% 可靠的路径，且成本极低**（把已有函数包一层）。
3. 所以：**地基 = 注入行为（对应 Node 版 `ToolDef.fn`）；DOM 模拟 = 可选的 best-effort 默认**。
4. 框架应向开发者 / DevTools **暴露每个绑定的「触发保真度」**（原生=高；仅 DOM 模拟=可能不准）。

## 运行

```bash
pnpm test        # 跑矩阵，打印对照表
pnpm typecheck
pnpm dev         # 打开 /demo/ 手动点着玩
```

## 文件

- `src/lab/scenarios.ts` —— 场景 × 策略的矩阵定义（核心产物）
- `src/lab/components/*.vue` —— 故意混入的各类控件
- `test/trigger-lab.test.ts` —— 断言 + 打印对照表
- `demo/` —— 可视化实验台
- `src/core`、`src/adapters` —— 从 001 复制来的内核与 Vue 适配器
