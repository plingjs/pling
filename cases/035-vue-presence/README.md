# 存在感：让人看见 Agent 正在操作什么

agent 操作页面时，人得看得见它在动哪。本案例把「当前目标」画出来——
**业务代码零改动**，`v-tool` 注册时顺手交给框架，执行器在开始 / 交接 / 结束时各报一次状态。

```bash
cp .env.example .env.local                # 填 VITE_AGENT_API_KEY（或走 @plingjs/server 网关）
pnpm --filter @plingjs/case-035-vue-presence dev
pnpm --filter @plingjs/case-035-vue-presence test
```

打开 `/demo/`：

- 「上传附件」→ 模型发起人工接力，**光圈落在上传按钮上**，一直到你选好文件；
- 「把已完成的待办都清掉」→ 每点一次，目标控件亮一下（默认 700ms，防「闪一下看不见」）；
- 「导出待办」→ 验证码那一步同样高亮，人做完 agent 才继续。

关掉 / 换画法：`createPling({ presence: false })`、`{ effect: "spotlight" }`、`{ render }`。

详见 `docs/TUTORIAL.md`。
