# 059 · 跨适配器一致性契约

同一份 Todo 业务分别挂载到 Vue、React 与原生 JS，验证三端在**动作投影、记录、确认、错误与流式对话**上遵守同一套契约。

```bash
pnpm --filter @plingjs/case-059-cross-adapter-contract test
pnpm --filter @plingjs/case-059-cross-adapter-contract typecheck
```

这里不是三套测试的拼盘：`test/harness.tsx` 只写三份很薄的挂载代码，断言全部跑在共享的
`projectSnapshot()` 与 `createExecutor()` 上。任何一端私自改变动作形状、记录 id、确认请求或
错误码，都会在同一组测试里失败。

| 文件 | 作用 |
| --- | --- |
| `test/model.ts` | 三端共用的 Todo 数据模型（含同名待办） |
| `test/harness.tsx` | React / Vue / Vanilla 的动作、记录、动态列表与销毁 |
| `test/parity.test.ts` | 动作 / 记录投影、动态更新、错误与确认、清理 |
| `test/chat-harness.tsx` | 三端真实问答入口 + 确定性受控 LLM |
| `test/streaming.test.ts` | 流式增量、final 收口、取消与动作流水 |

详细背景与用法见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)；对外说明见
[`website/evidence/conformance-and-interoperability-matrix.md`](../../website/evidence/conformance-and-interoperability-matrix.md)。

> 这个案例是**证据与回归**，不是新的发布包。`createControlledLlm()` 属于案例内部测试工具，
> 不构成 `@plingjs/agent` 的公开 API。
