# 005 · 订单后台（复杂场景）

> 由 `cases/004-vue-element-tools` 复制而来（copy-forward）。
> 把 004 里"老实说的三个风险"做成真实场景，并各自给出解法。

## 场景

订单后台：搜索（输入 + 回车）、状态筛选（自定义下拉）、排序（自定义控件）、42 行订单表格（每行审批 / 删除）。

## 风险一：自定义组件的 DOM 模拟不可靠 → 保真度 + `run`

| 控件 | 情况 | `fidelity` | 结果 |
| --- | --- | --- | --- |
| `SortToggle`（自定义组件，根元素不是点击目标） | 没给 `run` | **low** | 执行返回 `{ ok:true, fidelity:"low", warning:"仅 DOM 模拟，效果未验证" }`，**实际没生效**（有测试断言） |
| `StatusSelect`（自定义下拉，非原生 select） | 给了 `run` | **high** | 注入，保证筛选成功 |
| `search_submit`（原生 button） | —— | high | DOM 模拟可靠 |

推断规则：**给了 `run` → high；原生可交互元素（button / a / input / select / textarea）→ high；其余 → low**。可在声明里用 `fidelity` 覆盖。

## 风险二：列表 action 爆炸 → 作用域裁剪

- 42 行**全部渲染**（都在 DOM 里）= 84 个行内动作。
- `v-tool` 带 `scope: 'order:SO-xxxx'`；App 用 `pageelf.setActiveScopes(窗口)` 只把"当前窗口的 10 行"设为活跃。
- 面板显示：**已声明可用 91 → 裁剪后暴露 27**（行内动作 84 → 20）。
- 移动窗口后，暴露的订单随之改变。

## 风险三：输入不是一次 `type` 就完事

- 搜索框声明了**两个**动作：`search_query`（fill）+ `search_enter`（press `Enter`）。
- 测试证明：`type` 单独**无效**（列表不变）；`type` + `press(Enter)` 才真正筛选。
- 为此新增 `press` 原语（keydown / keyup），补上"聚焦 → 输入 → 回车 / 失焦"序列的最后一环。

## 相对 004 新增的能力

- 一个元素可挂**多个** `v-tool`（传数组）
- `fidelity`：自动推断 + 可覆盖；低保真度的执行结果带 `warning`
- `scope` + `setActiveScopes()`：作用域裁剪
- `press` 原语

## 运行

```bash
pnpm dev      # 打开 /demo/，左右对照着点
pnpm test     # 20 个用例
pnpm build
```

## 文件

- `src/data/orders.ts` —— 确定性订单数据
- `src/components/OrderAdmin.vue` —— 业务页面（复杂场景）
- `src/components/StatusSelect.vue` / `SortToggle.vue` —— 两个自定义组件（高 / 低保真度对照）
- `src/components/ToolPanel.vue` —— 自动收集的面板（保真度徽章 + 裁剪统计 + 组合示例）
- `src/tool/directive.ts` —— `v-tool` 指令（多工具 / 保真度 / 作用域）
- `src/core/registry.ts` —— `setActiveScopes()`；`src/core/runtime.ts` —— 低保真度结果带 warning
- `test/order-admin.test.ts` —— 三个风险各一组断言
