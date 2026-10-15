# AGENTS.md · pageelf 工作约定

本文件是仓库级约定，所有后续工作（含 AI Agent）都必须遵守。

## 1. 仓库结构：框架 / 业务 分离

```
packages/     框架（唯一真相，可被多个业务复用）
  core/         @pageelf/core  —— 框架无关内核（不含任何框架概念）
  agent/        @pageelf/agent —— agent 层：循环 / 上下文 / 协议 / 确认 / 钩子 / 观测 / 评测（同构）
  vue/          @pageelf/vue   —— Vue 适配器 + 指令 + 问答入口 / 调试面板
cases/        业务案例：只放业务组件 / 数据 / demo / 业务测试，零框架代码
archive/      历史快照（001–007）：框架收敛前的逐版证据，只读
docs/         设计文档与案例索引
opensource/   只读参考基线
```

**硬性要求**

- 框架代码只允许出现在 `packages/`。业务案例里**不允许**再出现 `src/core`、`src/tool`、`src/adapters`。
- 框架**不允许** import 业务模块。业务需要的能力，通过 props / 事件 / 插槽暴露（例：`AgentPanel` 的 `@executed` 与 `#compose`）。
- `@pageelf/core` 里不允许出现 Vue / React 概念；框架相关的东西放各自的适配器包。
- `@pageelf/agent` 里不允许出现任何 UI 框架概念（它是同构的，将来 Node 侧要复用同一个循环）。
- **状态暴露（`useAgentState`）只读**：写回一律走 `v-tool` 声明成动作（这样才有权限与确认闸门）。
  并且只暴露「对 agent 有意义的视图」，**不许把整个 store（Pinia / Vuex）倒进上下文**——理由见 `docs/STATE-01.md`。

## 2. 依赖：只保留一份 node_modules

pnpm workspace（`packages/*`、`cases/*`、`archive/*` 为成员），依赖落在共享 store，零冗余。
新案例不要自行 `npm install`；`packages/*` 之间用 `workspace:*` 互相引用。

## 3. 快照式迭代（copy-forward）

方案仍在演进，**每一次成果都放进独立文件夹**，互不覆盖。

- 新业务案例：`cases/NNN-<简述>`；基于前面的做 → 先 `cp -r`（或 `rsync -a`）复制成新编号再改，**不直接改旧的**。
- 框架本身在 `packages/` 里**就地演进**（它已经是唯一真相，不再逐版复制）。
- 要冻结某一版的框架行为作为证据 → 整份快照进 `archive/`，此后只读。
- **历史成果永不删除**：收敛只做「移动位置」，不许删文件夹。`archive/001` ~ `archive/007` 是逐版证据，必须一直在；`archive/` 是只读区，不是垃圾区。要舍弃某版，先问用户。
- **每次新增 / 移动案例，必须同步更新 `docs/INDEX.md`。**

## 4. 文档

- 每个案例自带教程：`cases/<folder>/docs/TUTORIAL.md`，结构参考 Vue 文档：介绍 / 快速上手 / 详细功能 / API 参考 / 已知限制。
- 内部设计 / 讨论文档用中文；对外开源文档（README 等）用英文或中英双语。

## 5. 验证

改完跑根目录的 `pnpm check`（边界守卫，见 `scripts/check-boundaries.mjs`）、`pnpm typecheck` 与 `pnpm test`（后两者递归覆盖 `packages/` + `cases/` + `archive/`）；单个包 / 案例用 `pnpm --filter <name> test`，起案例用 `pnpm --filter <name> dev`。
