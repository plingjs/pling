# 交互覆盖率 API

## `PlingElement.inspectCoverage()`

`createPling()` 返回的 `PlingElement` 提供只读扫描方法：

```ts
inspectCoverage(): CoverageReport
```

应在 Vue 应用挂载后调用。它扫描应用 mount root 中当前可操作的候选控件，不会更改注册表、动作权限或 Agent 上下文。

`createPling({ diagnostics })` 控制开发期自动扫描：

| 值 | 行为 |
| --- | --- |
| 省略 | Vite dev 首次挂载后自动扫描；测试 / 生产构建静默 |
| `true` | 强制自动扫描一次 |
| `false` | 关闭自动扫描，仍可手动调用 `inspectCoverage()` |

自动扫描发现 `missing > 0` 时只通过 `onWarn` 提示，不会注册动作。

## `CoverageReport`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `total` | `number` | 识别到的候选控件总数 |
| `declared` | `number` | 元素自身有 `v-tool` 的数量 |
| `derived` | `number` | 有 L1 派生动作的数量 |
| `grouped` | `number` | 位于显式声明祖先下的控件数；需人工核对 |
| `missing` | `number` | 没有直接声明、派生或祖先声明的数量 |
| `coveragePercent` | `number \| null` | `(declared + derived + grouped) / total` 的百分数；`total` 为 0 时为 `null` |
| `targets` | `CoverageTarget[]` | 需要检查的 `grouped` 与 `missing` 元素 |

## `CoverageTarget`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `element` | `string` | 标签和可选 id，如 `button#save`；用于定位诊断对象，不是执行选择器 |
| `label` | `string` | 依次从 `aria-label`、`title`、元素文案、`value`、`name` 或 `id` 取得；没有时回退为 ARIA role 或提示文本 |
| `status` | `CoverageStatus` | `"declared" \| "derived" \| "grouped" \| "missing"`；当前 `targets` 只包含后两类 |
| `actions` | `string[] \| undefined` | 最近显式声明祖先上的动作 id，仅 `grouped` 时可能出现 |

## 扫描候选与过滤

候选包含：`button`、`a[href]`、非 hidden 的 `input`、`select`、`textarea`、`summary`、`contenteditable="true"`，以及 `button`、`checkbox`、`tab`、`combobox` 等常见 ARIA roles。

原生禁用、`aria-disabled="true"`、隐藏、`inert`、`aria-hidden="true"`、`data-pling-ignore` 与 `data-pling-ui` 元素及其对应子树会被过滤。报告不识别所有自定义组件，也不分析容器动作的运行语义；`grouped` 需要开发者复核。

类型从 `@plingjs/vue` 导出：

```ts
import type { CoverageReport, CoverageStatus, CoverageTarget } from "@plingjs/vue";
```
