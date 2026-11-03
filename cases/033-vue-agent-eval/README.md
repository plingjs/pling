# 页面 agent 评测集

这个案例用同一套订单页面回答一个问题：**agent 到底有没有把事做成？**

评测同时检查两层结果：

- 过程：调用了哪些动作，有没有调用不该调用的动作；
- 结果：订单数据、当前路由是否真的变成了预期状态。

动作调用对了、但业务没有变化，或者一路报错最后碰巧答对，都不算通过。评测语料在
[`src/eval/suite.ts`](./src/eval/suite.ts)，用例本身与模型无关：CI 用脚本模型保证可重复，
把同一组 `cases` 换成真模型就能做人工评测。

## 跑起来

```bash
pnpm --filter @plingjs/case-033-vue-agent-eval test:eval
pnpm --filter @plingjs/case-033-vue-agent-eval dev
```

打开 Vite 输出的地址（默认 `http://localhost:5173/demo/`），可以像 030 一样聊天操作页面。真模型手动评测：

```bash
cp cases/033-vue-agent-eval/.env.example cases/033-vue-agent-eval/.env.local
# 填入 VITE_AGENT_API_KEY
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-033-vue-agent-eval test
```

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
