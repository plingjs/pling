# 案例 026 · 区域语义（让模型先看懂页面）

**一句话**：业务只在容器上补了 `v-scope="{ role, label, description }"`，模型拿到的就不再是一张
扁平的动作清单，而是一棵“页面结构树” —— 两个都叫「确认」的按钮，靠所在区域就能分清。

## 跑起来

```bash
pnpm --filter @plingjs/case-026-vue-regions dev     # 打开 /demo/
pnpm --filter @plingjs/case-026-vue-regions test
```

演示默认用脚本模型（不联网）。打开浮窗，先点「编辑 SO-1002 的备注（弹窗）」，再点
「搜索订单 SO-1005」。打开右上角「演示控制台」，能看到：

- **模型看到的页面结构**：页面 → 工具栏 / 订单列表 / 业务审计；弹窗打开后多一个「编辑订单弹窗」；
- **动作的区域路径**：`search_submit → 订单后台 / 筛选与工具栏`、
  `dialog_save → 订单后台 / 编辑订单弹窗`；
- 两个按钮的可见文案都含「确认」，但动作说明与区域路径完全不同。

## 业务改了什么

| 改动 | 位置 | 为什么 |
| --- | --- | --- |
| 页面容器加 `v-scope` 的 `role: 'page'` / `description` | `src/components/OrderAdmin.vue` | 告诉模型“这是一整页，管订单” |
| 工具栏容器加 `v-scope` 的 `role: 'toolbar'` / `description` | 同上 | 「确认筛选」在这一块，只筛列表 |
| 列表容器补 `role: 'list'` / `description` | 同上 | 行内动作只对可见行开放 |
| 审计区补 `role: 'aside'` / `description` | 同上 | 明确它不是操作入口 |
| 弹窗 `v-scope` 补 `role: 'dialog'` / `description` / `parent` | `src/components/EditDialog.vue` | 弹窗在 DOM 里不在页面容器内，显式接回页面树 |

没有新增动作、没有新增状态、没有新增业务函数。`v-tool` / `v-record` / `useAgentState` 的写法都不变。

## 你会看到的结果

模型上下文里多出一段：

```text
## 页面结构（区域）
- 页面「订单后台」(orders_admin)：管理订单的主页面……；在视口内
  - 工具栏「筛选与工具栏」(filters)：搜索订单、按状态筛选……；在视口内；动作 6/6
  - 列表「订单列表」(orders)：每行一张订单……；在视口内；动作 16/16
  - 侧栏「业务审计」(activity)：业务侧记录的最近操作……；在视口内
```

动作行末尾的标签从 `区域:orders` 变成 `区域:订单后台 / 订单列表`。
弹窗打开后，弹窗自己的动作带 `区域:订单后台 / 编辑订单弹窗`。

## 文档

- 本案例教程：[`docs/TUTORIAL.md`](./docs/TUTORIAL.md)
- 设计记录：[`docs/PERCEPTION-01.md`](../../docs/PERCEPTION-01.md) §25
- 文档站：[`区域、可见性与遮挡`](../../website/vue/regions-visibility-and-overlays.md)
- 主教程：[`docs/GUIDE.md`](../../docs/GUIDE.md) §4.2
