# 008 · 订单后台（业务案例）

> 框架收敛进 `packages/` 之后的**第一个业务案例**。
> 这个文件夹里**没有任何框架代码**——它只依赖 `@pageelf/vue`。

## 这个案例想证明什么

「框架收敛 + 业务分离」之后，一个存量 Vue 业务接入 pageelf 的最小成本是多少。

答案是：**业务组件里只多了一行 `v-tool`，`<script setup>` 的业务逻辑一行没改**；框架的一切（指令、作用域、目标解析、面板）都从包里来。

## 业务侧有什么

| 文件 | 是什么 |
| --- | --- |
| `src/components/OrderAdmin.vue` | 订单后台：搜索 / 状态筛选 / 排序 / 42 行列表 / 操作审计日志 |
| `src/components/SortToggle.vue` | 自定义组件：包装 div 里只有一个 button（框架自动定位到它） |
| `src/components/StatusSelect.vue` | 自定义下拉：非原生 `<select>`，需要 `run` 注入 |
| `src/components/ExportMenu.vue` | 自定义组件：包装 span 里**两个** button（候选不唯一 → 需要 `target` 消歧） |
| `src/data/orders.ts` / `src/data/activity.ts` | 业务数据 + 业务审计日志 |
| `demo/` | 两栏宿主页：左业务 / 右 `AgentPanel` |

## 用到框架的哪些能力

```ts
import { createPageelf, usePageelf, AgentPanel } from "@pageelf/vue";
import { createPolicy, createRuntime } from "@pageelf/core";
```

- `v-tool` 元素级声明、`v-scope` 容器级作用域
- 自动可见性裁剪 + 探索动作（滚动列表，暴露范围实时变化）
- 保真度阶梯：`high`（原生 / `run`）/ `auto`（框架自动定位）/ `low`（需要人介入）
- `AgentPanel` 通用调试面板；业务通过 `@executed` 接审计日志、`#compose` 插槽接自定义组合

## 运行

```bash
pnpm --filter @pageelf/case-008-vue-order-admin dev      # 打开 /demo/
pnpm --filter @pageelf/case-008-vue-order-admin test     # 8 个业务测试
pnpm --filter @pageelf/case-008-vue-order-admin build
```

教程见 `docs/TUTORIAL.md`。
