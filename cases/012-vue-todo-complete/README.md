# 案例 012 · 完整版 Todo（纯 Vue + 本地 state）+ 聊天入口

**一句话**：一个功能完整的 Todo 应用，业务侧是**纯 Vue 3 + 本地 state**
（7 个组件、零框架代码）；右下角后加了一个**纯聊天**的 agent 入口 ——
它不认识 Todo，只跟 agent 会话打交道。

两件事各有各的用途：

- **业务代码**是「对照组」：一个正常的、开发者愿意写的 Vue 应用长什么样；
- **聊天入口**是「接入对照组」：加一层机器可读/可对话的能力，业务要动几处代码（答案：**0 处**）。

## 跑起来

```bash
pnpm install
pnpm --filter @pageelf/case-012-vue-todo-complete dev     # 打开 /demo/
pnpm --filter @pageelf/case-012-vue-todo-complete test    # 56 个用例
```

想让聊天真的能答话（否则面板上会提示「缺什么、怎么补」，不会静默失败）：

```bash
cp .env.example .env.local     # 填 VITE_AGENT_API_KEY 等，然后重启 dev server
```

## 功能

**Todo（业务，无框架）**

- 新增（文本 + 优先级，回车或点「添加」）
- 勾选完成 / 取消完成
- 内联编辑（双击文本或点「编辑」，回车保存、Esc 取消、失焦保存）
- 删除单条 · 全部完成 / 全部取消 · 清除已完成
- 筛选：全部 / 未完成 / 已完成（各带数量）· 搜索（与筛选叠加）
- 改优先级（行左侧色条跟着变）· 计数与完成度进度条
- localStorage 持久化 + 「重置为初始数据」

**聊天入口（agent，独立一层）**

- 右下角浮层，可收起；多轮对话，历史会累积
- 模型连接信息全在 `agent.config.ts` + `.env.local`（代码里不写密钥）
- 走 `createLlmChain`：分类重试 / 退避 / 熔断 / token 与耗时统计（面板底部那行就是它）
- **流式输出**：模型边生成边显示（`VITE_AGENT_STREAM=false` 可关）；**「停止」真的会中断在飞的请求**
- **上下文与轮数可配**：`VITE_AGENT_MAX_TURNS` / `_CONTEXT_TOKENS` / `_RESERVE_FOR_OUTPUT` / `_COMPACT_RATIO` / `_KEEP_RECENT`，
  面板上实时显示「上下文 1234 / 8192（5734 起压缩）」；填错会点名报错，不静默
- 没配置时：面板顶部横幅 + 发送后直接给「缺什么、怎么补」，**不发请求**

## 目录

| 位置 | 是什么 |
| --- | --- |
| `src/types.ts` | `Todo` / `Priority` / `Filter` 与展示用的常量 |
| `src/composables/todos.ts` | **全部状态与动作**：`createTodos()` 工厂 + `provideTodos()` / `useTodos()` |
| `src/components/*.vue` | `TodoApp`（根，provide）、`TodoHeader`、`TodoComposer`、`TodoToolbar`、`TodoList`、`TodoItem`、`TodoFooter` —— **这 7 个文件一行框架代码都没有** |
| `agent.config.ts` | **模型配置**：换模型改这里（或改 `.env.local`，代码不用动） |
| `.env.example` | 可配的环境变量清单（复制成 `.env.local`） |
| `src/agent/chat.ts` | 接线：`createOpenAiLlm` → `createLlmChain` → `createLocalSession`（**不传 registry / policy** = 纯聊天） |
| `src/components/TodoChat.vue` | 聊天入口浮层（自己写的小面板，不依赖 `<AgentChat>` 的页面操作文案） |
| `demo/` | 页面外壳：`<TodoApp>` + `<TodoChat>` |
| `test/` | 状态机 15 + DOM 14 + 聊天 17 + 配置 10 |

教程：`docs/TUTORIAL.md`。

## 这一版刻意不做什么

- 不用 Pinia / Vuex（状态就是一个 composable，`provide` 下去）
- 不给业务组件加任何「给机器看」的标记（`v-tool` 是下一版的事）
- 聊天**不能**替你改 todo —— 它没有页面能力。这恰好是「纯聊天」和「页面 agent」的分界：
  前半段先证明「不碰业务也能接上模型」，后半段再证明「声明了页面能力之后能干什么」。
