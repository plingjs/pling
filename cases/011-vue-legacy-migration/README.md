# 案例 011 · 迁移演练（存量 Vue 项目接入 pageelf）

**一句话**：造一个真实感的存量项目（Pinia + 自研组件库 + 13 个业务源码文件，零 pageelf 依赖），
真的迁移一遍，然后用脚本量出来 —— **13 个文件只动了 2 个，7 处声明，全部 store / 组件库 / 数据层逐字节没变**。

## 跑起来

```bash
pnpm install

# 量一把（本案例的主角）
node cases/011-vue-legacy-migration/scripts/measure-migration.mjs

pnpm --filter @pageelf/case-011-vue-legacy-migration test    # 14 个用例
pnpm --filter @pageelf/case-011-vue-legacy-migration dev
#   /demo/           迁移后（左栏业务 + 右栏 agent）
#   /demo/legacy.html   迁移前（同一个页面，没有 agent）
```

两张页面长得一样、点起来一样 —— 这是第一条底线。

## 目录

| 目录 | 是什么 |
| --- | --- |
| `legacy/` | **迁移前的完整项目**：`stores/`（Pinia）× 2、`components/ui/` 自研组件库 × 4、页面组件 × 6、`data/`、`main.ts` |
| `src/` | **迁移后** = `legacy/` + 7 处声明（只有 `OrderToolbar.vue` / `OrderTable.vue` 两个文件被改） |
| `demo/` | 演练台：`main.ts`（入口接线）、`expose.ts`（状态暴露）、`App.vue`（左业务 + 右 agent） |
| `scripts/measure-migration.mjs` | 量化脚本：逐文件行级 diff，分「业务改造 / 入口 / 新增」三个桶 |
| `test/` | 迁移前后行为一致（parity）、agent 端到端、量化数字钉成回归 |

## 这一版证明了什么

| 结论 | 证据 |
| --- | --- |
| 13 个业务文件只改 2 个 | `scripts/measure-migration.mjs`、`test/migration-cost.test.ts` |
| store / 组件库 / 数据层零改动 | 同上（脚本按内容比对，11 个文件逐字节相同） |
| 迁移前后行为一模一样 | `test/parity.test.ts`（同一套 DOM 操作喂两个版本，结果 `toEqual`） |
| 迁移后 agent 能真的改业务 | `test/agent-flow.test.ts`（排序 / 搜索 / 筛选 / 删除 / 审批） |
| Pinia 状态零侵入暴露 | `demo/expose.ts` + 入口 `app.runWithContext(exposeOrderState)` |
| 42 行列表只暴露可见的 8 行 | 真机实测（headless Chrome）：`v-scope` + 几何可见性 |

教程：`docs/TUTORIAL.md`（含「七处声明逐个说清」「状态住在哪就改哪」）。
