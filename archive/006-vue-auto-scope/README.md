# 006 · 自动作用域与探索

> 由 `cases/005-vue-order-admin` 复制而来（copy-forward）。
> 005 的裁剪要开发者手动维护，而且裁剪之后模型不知道「还有更多」。这一版把两件事都反过来做。

## 场景

还是订单后台：42 行订单，每行审批 / 删除，表格放在一个可滚动的容器里（`.table-wrap`，`max-height: 340px`）。

## 相对 005 新增的能力

| 能力 | 005 | 006 |
| --- | --- | --- |
| 作用域声明 | 每个 `v-tool` 手写 `scope` | 容器上写一次 `v-scope`，子元素**自动继承** |
| 裁剪触发 | 开发者算窗口 + `setActiveScopes()` | `IntersectionObserver` 按**真实可见性**自动激活 |
| 裁剪后的信息 | 没了 | 快照带 `{ total, visible, hasMore }` |
| 找回内容 | 无 | 自动生成 `pageelf_reveal_<id>` / `pageelf_scroll_<id>` |
| 模型上下文 | 只有动作列表 | 多一段「有内容未展示的区域」 |

## 两个观察面

每个 `v-scope` 容器建两个 `IntersectionObserver`：

- **页面级**（`root: null`）：容器在不在浏览器视口里 → 决定该作用域的**活跃 / 不活跃**；
- **容器级**（`root: 容器`）：容器里的每个动作元素在不在容器可视区 → 决定**单个动作是否暴露**。

在 jsdom / 没有 `IntersectionObserver` 的环境里退化为「默认全部可见」，不会误藏动作。

## 面板为什么固定视口高度

`demo/App.vue` 里右栏是 `position: sticky` + `height: calc(100vh - 48px)` + 自己滚动。

不是样式偏好，是修 bug：面板内容会随可见性增减（24 项 ↔ 6 项），一旦它参与文档高度，就形成
「页面滚动 → 作用域失活 → 面板变矮 → 文档变矮 → scrollTop 被夹回顶部」的自咬回路（实测文档高度 2238 → 816）。
详见 `docs/TUTORIAL.md` 的「踩坑」一节。

## 探索闭环（测试里就是这么走的）

```
目标在第 2 屏且不可见
  → 快照里没有它，但 scopes 说 hasMore = true
  → 调 pageelf_scroll_orders { direction: "next" }
  → 可见性变化 → 重新快照 → 目标出现 → 操作成功
```

## 运行

```bash
pnpm --filter @pageelf/case-006-vue-auto-scope dev      # 打开 /demo/
pnpm --filter @pageelf/case-006-vue-auto-scope test     # 26 个用例
pnpm --filter @pageelf/case-006-vue-auto-scope build
```

## 文件

- `src/tool/scope.ts` —— ★ 新增：`ScopeController`（可见性 + 探索引擎）
- `src/tool/directive.ts` —— ★ `v-scope` 指令、作用域继承、自动探索动作
- `src/core/registry.ts` —— ★ `declareScope` / `setAutoScopes` / `snapshot().scopes`
- `src/core/types.ts` —— ★ `Binding.isVisible` / `Binding.resolveScope`
- `src/core/runtime.ts` —— ★ 上下文里加「有内容未展示的区域」
- `src/components/OrderAdmin.vue` —— 改用 `v-scope`，去掉手写窗口
- `src/components/ToolPanel.vue` —— 展示每个区域的裁剪情况
- `test/helpers/fake-io.ts` —— 可控的 `IntersectionObserver` 替身
- `test/auto-scope.test.ts` —— 继承 / 裁剪 / 元信息 / 探索闭环
- `docs/TUTORIAL.md` —— 本版教程（介绍 / 快速上手 / 详细功能 / API / 取舍）
