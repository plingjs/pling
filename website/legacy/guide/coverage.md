# 交互声明覆盖率

存量页面接入 Pling 时，动作注册表只会显示已经声明或自动派生的动作；未声明的控件不会被注册。`pling.inspectCoverage()` 可以扫描当前 Vue 应用的挂载范围，列出未声明控件，帮助开发者完成迁移检查。

## 查看报告

`createPling()` 返回的实例在 `app.mount()` 后可以读取报告：

```ts
const pling = createPling();
app.use(pling.plugin);
app.mount("#app");

const report = pling.inspectCoverage();
console.table(report.targets);
```

也可以在 `<AgentPanel>` 中查看。面板挂载时扫描一次，并提供「重新扫描」按钮，供路由或 DOM 更新后使用。

## 开发期自动提示

`createPling()` 默认在 Vite dev 首次挂载后自动扫描一次。发现未声明控件时，会通过 `onWarn`
输出一行可操作提示，例如：

```text
pling: 交互声明覆盖率 67% —— 1/3 个可操作控件还没有声明，Agent 看不到它们。
需要开放的元素补上 v-tool；不打算开放就保持原样。调用 pling.inspectCoverage() 或打开 <AgentPanel /> 查看明细。
```

它只读取 DOM，不会自动增加动作。测试和生产构建默认静默；需要显式控制时：

```ts
createPling({ diagnostics: false }); // 关掉
createPling({ diagnostics: true });  // 强制开启（例如迁移检查脚本）
```

## 报告状态

| 状态 | 含义 |
| --- | --- |
| `declared` | 元素本身声明了 `v-tool` |
| `derived` | 元素由 `createPling({ derive: true })` 派生 |
| `grouped` | 元素在一个显式 `v-tool` 容器下；列出供人工核对 |
| `missing` | 元素没有直接声明、派生动作或容器级声明 |

`coveragePercent` 按 `(declared + derived + grouped) / total` 计算。容器级声明会被计入覆盖率，但这只是 DOM 结构上的关联；开发者仍要确认容器动作是否代表其子控件。没有候选元素时百分比为 `null`。

## 扫描边界

扫描按钮、带 `href` 的链接、非隐藏输入框、`select`、`textarea`、`summary`、`contenteditable="true"` 和常见 ARIA 控件角色。不可操作的控件，以及 `data-pling-ignore` / `data-pling-ui` 下的子树会被忽略。每次扫描读取当前 DOM，因此页面切换后重新扫描不会保留已卸载控件。

该报告是开发期诊断：它不注册动作、不进入模型上下文，也不改变权限。扫描会进入 open shadow root；iframe 里的应用按各自的 mount root 单独扫描，不跨 document 合并。自定义组件、closed shadow root、跨域 iframe、复杂遮挡和组件内部语义不在自动识别范围内；覆盖率不能代表声明的动作是否安全或准确。

完整的字段列表见[参考：交互覆盖率 API](/reference/coverage)。对应案例为仓库中的 `cases/032-vue-coverage`。
