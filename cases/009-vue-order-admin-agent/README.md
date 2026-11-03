# 案例 009 · 订单后台 + agent 闭环

**一句话**：业务代码与 `008` **逐字节相同**（`src/` 一行没改），只多接了 `@plingjs/agent` ——
用户说一句自然语言，agent 通过「声明层」操作真实页面，业务 DOM 真的变了。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-009-vue-order-admin-agent dev     # 打开 /demo/
pnpm --filter @plingjs/case-009-vue-order-admin-agent test    # 端到端 + 业务回归
```

右栏是框架提供的问答入口 `<AgentChat>`：点一个任务按钮，或直接输入一句带关键词的话
（排序 / 搜索 / 待审批 / 审批 / 删除 / 导出）。本期用**脚本模型**驱动，不联网、不花钱；
接真模型见 `docs/TUTORIAL.md` 的「接入真模型」一节。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 一句话 → 多步原子操作 → 业务状态真的改变 | `test/agent-flow.test.ts` |
| 危险动作停在确认闸门；拒绝则业务零变化 | `src/../../packages/agent/src/approval-queue.ts` |
| 未声明 = 不可操作（模型只能收到 ACTION_NOT_FOUND + 可用动作清单） | `packages/agent/src/loop.ts` |
| 业务侧审计：agent 的每一步都落进业务自己的日志 | `demo/App.vue` |

教程：`docs/TUTORIAL.md`。
