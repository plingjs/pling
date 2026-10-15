# 案例 014 · 页面里只留一个标签

**一句话**：013 的业务原样（组件一行没改、`v-tool` 一个没动），把 `App.vue` 里那堆接线搬进框架 ——
这个页面里和 agent 有关的代码只剩 **`<AgentDock />`**；聊天入口回到 012 那种**悬浮按钮 + 抽屉**。

| | 013 | 014 |
| --- | --- | --- |
| 应用为 agent 写的代码 | `App.vue` ~50 行接线（会话 / 事件流 / 确认 / 水位 / 布局）+ `src/agent/session.ts` + `agent.config.ts` | **一个标签**；配置在 `.env.local` |
| 入口形态 | 右侧分栏 | 右下角悬浮按钮，点开是抽屉 |
| 业务组件 | 一行没改 | 逻辑一行没改；新增 1 处 `confirm: true`（批量动作「全部完成」要求确认） |

## 跑起来

```bash
pnpm install
cp .env.example .env.local                            # 填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @pageelf/case-014-vue-todo-dock dev     # 打开 /demo/
pnpm --filter @pageelf/case-014-vue-todo-dock test    # 50 个用例（真模型那 2 个默认跳过）

# 想用真模型验一遍（会花 token）
PAGEELF_REAL_MODEL=1 pnpm --filter @pageelf/case-014-vue-todo-dock test real-model
```

## 接入成本

| 位置 | 改动 |
| --- | --- |
| `demo/main.ts` | 2 行（和 013 一样：建实例 + `app.use`） |
| `demo/App.vue` | 1 个标签 `<AgentDock :quick="[...]" />` |
| `.env.local` | 模型配置（框架自己读 `VITE_AGENT_*`） |
| 被删掉的 | 013 的 `src/agent/session.ts`（~100 行）、`agent.config.ts`（~180 行）—— 都进了框架 |

## 三档用法（同一份代码，按需要停在哪一档都行）

1. **零配置**：`<AgentDock />`，配置放 `.env.local`。
2. **显式配置**：`createPageelf({ agent: { config, llm, gate } })`，或组件上 `:config` / `:gate`。
3. **完全自己来**：`<AgentChat>`（纯展示）+ `createAgentRuntime()`，UI 想怎么摆就怎么摆。

## 试一句

- `把「给猫买猫粮」标记为完成，然后新增一条「周五团建」` —— 一句话三步
- `把已完成的待办都清掉` —— danger 动作；打开面板上的「确认」会停下来问你
- `现在还有哪几条没完成？` —— 它答不准：这一版**没有**状态暴露（下一版）

## 文档

- `docs/TUTORIAL.md` —— 教程：一个标签背后发生了什么 / 配置三层 / API / 已知限制
- 上一版：`cases/013-vue-todo-agent`（接线写在页面里，能看到每个零件）
