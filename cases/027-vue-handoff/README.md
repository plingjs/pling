# 人工接力

**一句话**：有些步骤只能由人做 —— 图形验证码、短信验证码、滑块、U 盾、本人复核。
在 `v-tool` 上写 `handoff`，agent 会停止模拟点击，把这一步交还给人；人完成后，
框架用 `expect` 确认结果真的发生，再把回执交还给模型继续。

| | 确认（approval） | 接力（handoff） |
| --- | --- | --- |
| 人在回答什么 | 「允许 agent 做吗？」 | 「用户做完了吗？」 |
| 谁动手 | agent | **人** |
| 典型场景 | 删除、批量修改 | 验证码、滑块、签名、本人复核 |
| 面板按钮 | 批准本次 / 拒绝 | 我已完成 / 取消 |

## 跑起来

```bash
pnpm install
cp .env.example .env.local                  # 填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @plingjs/case-027-vue-handoff dev  # 打开 /demo/
pnpm --filter @plingjs/case-027-vue-handoff test # 56 个用例（真模型那 2 个默认跳过）

# 真模型（会花 token）
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-027-vue-handoff test real-model
```

## 试一遍

1. 打开右下角「Todo 助手」，输入：`导出待办`。
2. agent 调用流程 `export_todos`：先打开导出面板，然后停在 `export_submit`。
3. 弹窗里出现验证码 `7K3P`。**这一步面板不会替你做**；请自己输入并点「确认导出」。
4. 回到聊天窗点「我已完成」。框架确认 `exported` 已生成，模型收到成功回执并继续回答。
5. 切到「最近操作」：`export_submit` 那一步带「人工步骤已完成」。

验证码输入框**没有** `v-tool` —— 未注册不兜底，agent 看不到也填不了它。

## 业务侧改动

| 位置 | 改动 |
| --- | --- |
| `demo/main.ts` | `createPling()` + `app.use(pling.plugin)` |
| `demo/App.vue` | 一个 `<AgentDock />` |
| `TodoExport.vue` | `export_submit` 上增加 `handoff: { reason, expect }` |
| `.env.local` | 模型配置 |

`run` 不用写：接力动作本来就不由框架执行。

## 文档

- `docs/TUTORIAL.md` —— 场景 / 快速上手 / 详细机制 / API / 已知限制
- 教程主文：`website/vue/confirmation-and-human-handoff.md`
