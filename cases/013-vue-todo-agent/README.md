# 案例 013 · 最小闭环：接入 + 挂动作 + 聊天里连续操作

**一句话**：同一个 Todo（012 的业务，逻辑一行没改），每个可操作元素挂**一个** `v-tool`，
聊天里说一句话，agent 就自己连着做几步 —— 变化实时出现在左边的列表上。

```
cases/013-vue-todo-agent/   从 012 复制而来，012 原样保留
```

和 012 的关系，一句话说清：

| | 012 | 013 |
| --- | --- | --- |
| 业务 | 完整版 Todo，**零框架改动** | 同一套业务，4 个组件加了 `v-tool` 属性 |
| agent | 纯聊天（不绑页面） | 绑页面（同一个循环 + 一个 `registry`） |
| 问答入口 | 自己写的浮层 `TodoChat.vue` | 框架自带的 `<AgentChat>` |
| 能做什么 | 聊 | 聊 **+ 真的操作这个页面** |

## 跑起来

```bash
pnpm install
cp .env.example .env.local                              # 填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @pageelf/case-013-vue-todo-agent dev      # 打开 /demo/
pnpm --filter @pageelf/case-013-vue-todo-agent test     # 57 个用例（真模型那 2 个默认跳过）

# 想拿真模型验一遍（会花 token）
PAGEELF_REAL_MODEL=1 pnpm --filter @pageelf/case-013-vue-todo-agent test real-model
```

## 接入成本（本案例量的就是它）

| 位置 | 改动 | 逻辑改动 |
| --- | --- | --- |
| `demo/main.ts` | +2 行（建实例、`app.use`） | 无 |
| 4 个业务组件 | +129 行，**全是模板属性** | **0** |
| `src/agent/session.ts` | 新增（把 `registry` 交给会话） | — |
| `demo/App.vue` | 新增（左业务 / 右问答入口） | — |

17 处 `v-tool` 声明 → 页面上一共 **39 个动作**（行内一条待办 5 个：勾选 / 编辑 / 改优先级 / 进入编辑 / 删除）。

## 试一句

- `把「给猫买猫粮」标记为完成，然后新增一条「周五团建」` —— 一句话四步
- `把已完成的待办都清掉` —— danger 动作，开闸门时会停下来问你
- `现在还有哪几条没完成？` —— 它答不准：这一版**没有**状态暴露，模型看不到列表数据

## 下一版

`cases/014-vue-todo-dock`：业务完全不动，把这里的 `App.vue` 接线搬进框架 ——
页面里只剩一个 `<AgentDock />` 标签，入口是悬浮按钮 + 抽屉。

## 文档

- `docs/TUTORIAL.md` —— 教程：介绍 / 快速上手 / 详细功能 / API / 已知限制
