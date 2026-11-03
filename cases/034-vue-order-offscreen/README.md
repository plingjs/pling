# 案例 034 · 长列表：直接操作视口外的行

**一句话**：模型只知道订单号，不知道它在不在屏幕里；它调用 `remove_order { record: "SO-1001" }`，
框架先把这一行滚到眼前，等滚动落定，再执行删除。业务代码没有「为了 agent 先滚动」的特殊逻辑。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-034-vue-order-offscreen dev     # 打开 /demo/
pnpm --filter @plingjs/case-034-vue-order-offscreen test    # 60 个用例
```

点浮窗里的任务 **「不搜索，直接删除视口外的 SO-1001」**。观察三件事：

1. 右上角「可引用但不在视口」：42 个删除动作全在视口外，但仍有 42 条记录 id 可引用；
2. 「最近操作」里只有一次 `remove@order:SO-1001`，没有 `search_query` / `pling_scroll_orders`；
3. 表格自动滚到 SO-1001，这一行被真正删除。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 活跃区域内全部记录 id 的紧凑索引（不受字段条数上限影响） | `packages/core/src/registry.ts` 的 `Snapshot.recordIds` / `recordIdsTotal` |
| 视口外的行内动作不消失，单独进 `offscreenRecordActions` | `packages/core/src/registry.ts` |
| 折叠模板覆盖整类不可见动作，模型仍只看到一条 `remove_order` | `packages/agent/src/prompt.ts` 的 `modelActions()` |
| 执行前自动 `reveal()` → 等 `settle` → 重新检查可见性 | `packages/core/src/executor.ts` |
| `v-tool` / 自动派生动作提供 `reveal` | `packages/vue/src/directive.ts` / `derive.ts` |
| 模型提示：record 可填视口外 id，不需要先滚动 | `packages/agent/src/prompt.ts` 系统提示第 2e 条 |
| 端到端证据：不搜索、不手动滚动，删除视口外的行 | `test/offscreen.test.ts` |

## 它不是什么

- 不是「猜一个选择器去点」。`record` 必须是当前活跃区域里声明过的记录 id；猜 id 仍然失败。
- 不是虚拟列表兜底。只有**已经渲染进 DOM、但滚出可见区**的行才有 `reveal`；完全没渲染的行不存在动作。
- 不是无限制上下文。`recordIds` 默认最多 200 条，提示词里的 id 索引最多列 40 条，超出会明说还有多少。

教程：`docs/TUTORIAL.md`。设计说明：`docs/PERCEPTION-01.md` §31。
前后对照：`cases/022-vue-order-scroll`（滚动与落定）、`cases/016-vue-order-records`（记录与折叠）。
