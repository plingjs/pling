# 案例 037 · 订单后台 + 函数级工具（`useAgentTool`）

**一句话**：批量通过、导出、同步 CRM 这三件事**没有对应的按钮**，现在各用一段
`useAgentTool({ id, desc, run })` 就能交给 agent —— 参数、权限、确认、审计、敏感值
全部复用 `v-tool` 那条执行管线。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-037-vue-function-tools dev     # 打开 /demo/
pnpm --filter @plingjs/case-037-vue-function-tools test    # 60 个用例
```

右栏的「人工对照」按钮与 agent 调的是**同一份业务函数**，可以肉眼对比：

- 「通过全部待审批」→ 列表里 14 条待审批清零；
- 「导出 CSV」→ 返回导出了 42 行；
- 「同步 CRM」→ 返回同步了 42 条。

右下角打开助手，输入「一键通过所有待审批订单」「导出当前订单 CSV」「把订单同步到 CRM」，
效果与按钮完全一致；「最近操作」里能看到动作 id、参数与回执里的 `data`。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 没有 DOM 元素也能注册动作（原语 `call`，清单里显示「工具」） | `src/components/OrderAdmin.vue` 的三个 `useAgentTool` |
| 同一份业务函数既服务人工按钮，也服务 agent | 同上 + 右栏 `.tools-panel` |
| `available` 返回字符串 = 原因（「当前没有待审批订单」） | `approve_all_pending` |
| 返回值经有界序列化后进回执 `data`（`{ approved, ids }` / `{ rows, file }`） | `packages/core/src/executor.ts` |
| 参数校验 / 敏感值还原 / 确认闸门 / 事件与审计完全复用 | `packages/vue/src/tools.ts` + 执行流水线 |
| 组件卸载自动注销 | `onScopeDispose` |

教程：`docs/TUTORIAL.md`；指南：`website/vue/function-level-tools.md`；
参考：`website/reference/core-declarations-actions-records-regions-state.md`。
业务底子来自 `cases/016-vue-order-records`。
