# 002 · 触发保真度实验教程

> 本教程针对 `cases/002-vue-trigger-lab`。它**不是产品功能**，是一台实验台：用可复现的测试回答一个必须先回答的问题。

## 介绍

问题：**框架用 JS 去触发一个交互，哪条路真的有效？**

把「点击」「输入」当成 API 来用的人，往往会默认「派发一个 `click` 事件就等于用户点了」。这个默认在 Vue 里是否成立？这一版把常见的控件形态列成矩阵，挨个验证。

三条待验证的触发路径：

| 策略 | 做法 | 对应 Node 版 |
| --- | --- | --- |
| `dom` | 原生 setter 赋值 + 派发 `input` / `change` / `keydown` / `click` | 无（凭空猜 DOM） |
| `inject` | 开发者把 handler / setter 交给框架，框架直接调用 | `ToolDef.fn` |
| `method` | 调用组件 `defineExpose` 暴露的方法 | 无 |

## 快速上手

```bash
pnpm --filter @pageelf/case-002-vue-trigger-lab test        # 跑矩阵并打印对照表
pnpm --filter @pageelf/case-002-vue-trigger-lab dev         # 可视化实验台，打开 /demo/
```

测试会把整张对照表打印到控制台——它是这个案例真正的主要产物。

## 实验结果

| 场景 | DOM 模拟 | 注入行为 | 组件方法 |
| --- | --- | --- | --- |
| 原生 `<input v-model>` | ✅ | ✅ | — |
| 原生 `<button @click>` | ✅ | ✅ | — |
| 自定义输入组件（失焦才提交） | ❌ | ✅ | — |
| 自定义下拉（非原生 select） | ❌ | ✅ | ✅ |
| 回车提交（`@keydown.enter`） | ✅ | ✅ | — |
| 状态在独立 store 里 | ❌ | ✅ | — |
| contenteditable 备注 | ✅ | ✅ | — |

## 结论（这一版最重要的产出）

1. **DOM 模拟只对「原生元素 + 直接绑定」可靠。** 一旦跨过组件边界、或状态活在 store / 框架内部，模拟就失效——而且失效是**静默**的：不报错，只是什么也没发生。
2. **注入行为是唯一 100% 可靠的路径，而且成本极低**（把已有函数包一层）。
3. 因此架构上定调：
   - **注入 = 执行地基**（对应 Node 版 `ToolDef.fn`）；
   - **DOM 模拟 = best-effort 的默认值**，不是保证。
4. **框架必须把「这个动作有多可靠」暴露出来**（原生=高；仅 DOM 模拟=可能不准）。这条结论后来在 005 变成 `fidelity` 字段，在运行时表现为「低保真度的执行结果带 `warning`」。

## 详细功能

### 场景矩阵

`src/lab/scenarios.ts` 是核心产物。每个场景声明：

```ts
interface Scenario {
  id: string;
  title: string;
  strategies: Strategy[];        // 本场景要验哪几条路
  reset(): void;                 // 跑之前把状态复位
  read(): unknown;               // 读出来断言
  run: Partial<Record<Strategy, () => void>>;
  expected: Partial<Record<Strategy, boolean>>;  // 我们的预期
}
```

`expected` 是**写死的预期**：如果实际跑出来跟预期不符，测试会失败，逼我们更新认知。这张表是我们对 Vue 的断言，而不是「跑一遍记下来」的日志。

### 故意混入的控件

`src/lab/components/` 里放了三种最容易骗过 DOM 模拟的形态：

- `DebouncedInput.vue` —— 失焦 / 防抖之后才提交，中间态短暂到「派发完事件立刻读」是读不到的
- `PrioritySelect.vue` —— 自定义下拉，根元素不是原生 `<select>`
- `TodoHost.vue` —— 状态与渲染分离

## API 参考

| 导出 | 位置 | 说明 |
| --- | --- | --- |
| `scenarios` | `src/lab/scenarios.ts` | 场景 × 策略矩阵 |
| `STRATEGY_LABEL` | 同上 | 三条路径的中文名 |
| `Strategy` | 同上 | `"dom" \| "inject" \| "method"` |
| `lab` / `counterStore` / `controls` | `src/lab/state.ts` | 场景共享的状态与复位入口 |
| `src/core`、`src/adapters` | —— | 从 001 原样复制，本版未改 |

## 已知限制

- 只在 Vue 3 上验证过；React 的受控组件对「原生 setter + 派发」另有讲究（所以将来 React 单独做一份）。
- `contenteditable` 场景只覆盖了最简单的 `textContent` 写入。
- 结论是「组件边界之后 DOM 模拟不可靠」，但**没说不能做**：004 之后，DOM 模拟仍然是默认路径，只是不再假装它总是有效。

## 下一步

`cases/003-vue-tool-demo`（把「注入」做成对开发者最省事的形态）。
