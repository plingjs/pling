# 表单校验与页面反馈

一个只有「新建订单」表单的 Vue 页面：客户必填、金额大于 0、回款日是真实日期且不早于今天。

本案例验证：**动作失败后，模型能不能从页面反馈里学到该改哪个字段。**

## 跑起来

```bash
pnpm --filter @plingjs/case-028-vue-feedback dev
```

打开 `/demo/`，点右下角助手，选「先提交空表单，再根据反馈补全」。

没配 `.env.local` 时使用演示脚本模型；配置 `VITE_AGENT_*` 后自动改走真模型。

## 业务侧新增了什么

1. 输入 / 提交按钮上的 `v-tool`；
2. 校验错误上的 `v-feedback`（带 `message` / `field`）；
3. 输入上的标准 `aria-invalid` / `aria-errormessage`（框架自动收集）。

没有 `src/core`、`src/tool`、`src/adapters` —— 框架代码全部在 `packages/`。

## 你能观察到的

- 空提交：`records` 不变，但快照 `feedback` 出现三条字段错误，`changed` 报「新增 3 条页面反馈」；
- 第二次模型调用：系统提示里有 `字段：customer` / `客户不能为空`；
- 补全后提交：反馈消失、记录新增一行，`role=status` 的成功提示被自动收集；
- `data-pling-ui` 里的框架提示不会被收集；`class="error"` 也不会被猜成反馈。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
