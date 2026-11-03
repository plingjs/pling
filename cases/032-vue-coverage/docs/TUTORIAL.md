# Vue 交互声明覆盖率

> 前置：了解 `createPling()`、`v-tool` 和 `<AgentPanel>`。

## 1. 介绍

接入存量页面时，最容易漏掉的是“页面上有交互，但没有声明为 Agent 能力”的控件。只看动作注册表无法发现这些遗漏，因为 Pling 按设计不会为未声明元素兜底。

`pling.inspectCoverage()` 在当前 Vue 应用的挂载范围内扫描交互控件，并将它们分成四类：

| 状态 | 含义 |
| --- | --- |
| `declared` | 元素本身有 `v-tool` |
| `derived` | 元素由 `createPling({ derive: true })` 自动派生 |
| `grouped` | 元素位于一个显式 `v-tool` 容器内；计入覆盖率，但需要人工确认该容器动作是否代表此控件 |
| `missing` | 没有直接声明、派生动作或容器级声明 |

扫描是诊断，不会创建动作、不进入模型上下文，也不改变权限策略。容器级声明只是结构上的关联提示，不能证明容器动作覆盖了每个子控件。

开发期默认还会在首次挂载后自动扫一次。发现 `missing` 时，`createPling()` 通过 `onWarn`
输出覆盖率与数量，并提示查看明细；测试与生产构建默认静默。显式控制用
`createPling({ diagnostics: true | false })`。

## 2. 快速上手

从仓库根目录运行：

```bash
pnpm --filter @plingjs/case-032-vue-coverage dev
```

打开 `http://localhost:5193/demo/`，展开页面中的「开发者诊断：交互元素声明覆盖率」。案例页面故意放了一个已声明按钮、一个未声明按钮和一个未声明输入框；面板会显示计数和需要处理的元素。按「重新扫描」可在路由变化或 DOM 更新后重算。

也可以在自己的开发工具中读取报告：

```ts
import { createPling } from "@plingjs/vue";

const pling = createPling();
app.use(pling.plugin);
app.mount("#app");

const report = pling.inspectCoverage();
console.table(report.targets);
```

请在 `app.mount()` 之后扫描。扫描范围是这个应用的挂载元素，不包括同页上其他应用或挂件。

## 3. 详细功能

### 3.1 覆盖率计数

`total` 是扫描到的可操作候选元素数。`coveragePercent` 按 `(declared + derived + grouped) / total` 计算并四舍五入；没有候选元素时返回 `null`，避免把空页面误报成 100%。

`grouped` 会计入覆盖率，是因为它处于显式声明容器内；同时，`targets` 会逐项列出这些元素供人工检查。若容器动作只调整排序，而没有代表其子按钮的业务操作，不应把它当成已经完成的覆盖。

### 3.2 扫描范围与排除规则

扫描挂载根节点内的按钮、带 `href` 的链接、非隐藏输入框、`select`、`textarea`、`summary`、`contenteditable="true"`，以及常见 ARIA 控件角色（例如 `button`、`checkbox`、`tab`、`combobox`）。

不可操作的控件会跳过，包括原生 `disabled`、`aria-disabled="true"`、隐藏、`inert` 子树和 `aria-hidden="true"` 子树。带 `data-pling-ignore` 或 `data-pling-ui` 的元素及其子树也会跳过，因而调试面板和悬浮入口不会计入业务页面。

每次调用都会读取当下 DOM；Vue Router 卸载旧视图后，旧控件不会留在报告里。`AgentPanel` 在挂载时扫描一次，并提供手动重新扫描按钮，不会在每次响应式更新时持续轮询。

### 3.3 处理未声明控件

针对 `missing` 元素，开发者可以：

1. 给真实业务动作补上 `v-tool`，并写清动作说明与风险等级；
2. 确认它确实不应被 Agent 操作后，用 `data-pling-ignore` 排除该控件或局部区域；
3. 若使用自动派生，检查它是否属于受支持的原生按钮或链接，并核对派生文案与风险标记。

不要为了让百分比变高而给每个控件都声明动作。覆盖率报告不能判断操作是否安全、说明是否正确或一个控件是否真的属于业务能力。

## 4. API 参考

### `createPling({ diagnostics })`

- 省略：Vite dev 首次挂载自动扫描；测试 / 生产构建静默；
- `true`：强制自动扫描；
- `false`：关闭自动提示，仍可手动调用 `inspectCoverage()`。

自动扫描只调用 `onWarn`，不会注册动作。

`createPling()` 返回的 `PlingElement` 提供：

```ts
inspectCoverage(): CoverageReport
```

`CoverageReport` 包含：

- `total`、`declared`、`derived`、`grouped`、`missing`：数量；
- `coveragePercent: number | null`：覆盖率百分数；
- `targets: CoverageTarget[]`：未声明与容器级关联元素。

`CoverageTarget` 提供 `element`（标签和 id，如 `button#save`）、`label`、`status`，以及可选的容器动作 id `actions`。`label` 依次读取 `aria-label`、`title`、元素文案、`value`、`name` 或 `id`，最后回退到 ARIA role 或提示文本。这些标识用于开发诊断，不是执行选择器；执行始终走 Pling 的正式注册动作。

类型可从 `@plingjs/vue` 导入：

```ts
import type { CoverageReport, CoverageStatus, CoverageTarget } from "@plingjs/vue";
```

## 5. 已知限制

- 扫描的是一组明确列出的 HTML 元素与常见 ARIA role，不会识别所有自定义组件和自定义点击逻辑。
- `display`、`visibility`、原生 `disabled` 以及语义隐藏信号会参与过滤；复杂遮挡、Shadow DOM、iframe 和组件库内部状态不在此报告的判断范围内。
- `grouped` 是按最近的祖先 `v-tool` 标记做关联，不分析其 `run`、`steps` 或目标解析语义。
- 分数只衡量候选控件的声明覆盖情况，不代表页面能力完整度、安全性或 Agent 成功率。
