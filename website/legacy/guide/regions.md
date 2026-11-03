# 区域语义：让模型先看懂页面

## 为什么需要

只给模型一张动作清单，它知道“能点什么”，却不知道“页面长什么样”。
两个按钮都叫「确认」时，说明写得再像也会选错：

```text
- confirm_filter：确认当前筛选条件
- confirm_save：确认并保存备注
```

人不会这样找按钮。人先看布局：上面是工具栏，下面是列表，弹窗盖在上面；再在相关区域里找。
`v-scope` 的区域声明就是把这层结构交给模型。

## 声明一个区域

```vue
<section v-scope="{ id: 'orders_admin', label: '订单后台', role: 'page',
                    description: '管理订单的主页面：上方筛选，下方列表' }">
  <p v-scope="{ id: 'filters', label: '筛选与工具栏', role: 'toolbar',
                description: '搜索、筛选、排序、导出' }">
    <button v-tool="{ id: 'search_submit', desc: '确认筛选' }">确认筛选</button>
  </p>

  <div v-scope="{ id: 'orders', label: '订单列表', role: 'list',
                  description: '每行一张订单' }">
    <!-- 行内动作自动继承 orders；滚出视口时仍可按 record 引用 -->
  </div>
</section>
```

| 字段 | 作用 | 省略时 |
| --- | --- | --- |
| `id` | 区域 id（必填） | —— |
| `label` | 面向模型的区域名 | 用 `id` |
| `role` | 结构角色（见下表） | 显示为「区域」 |
| `description` | 这块区域是干什么的 | 不写 |
| `parent` | 显式父区域 | 自动取最近祖先 `v-scope` |

角色可选：`page`、`header`、`nav`、`main`、`aside`、`section`、`form`、`dialog`、
`toolbar`、`list`、`footer`。**角色只影响描述与排序，不参与权限。**

## 弹窗：显式接回页面树

弹窗常被 `<Teleport>` 挂到 `body`，DOM 里已经没有页面祖先：

```vue
<div v-scope="{ id: 'edit_dialog', label: '编辑订单弹窗', role: 'dialog',
                parent: 'orders_admin', description: '修改当前订单的备注' }">
```

不写 `parent` 也能用，只是它会变成根区域。

## 模型看到什么

系统上下文里自动多出一段页面结构，以及每条动作的区域路径：

```text
## Page structure (regions)
The `region:` tag on an action points here. For actions with the same or similar names, use the region to decide; look in the most relevant region first.
- page "订单后台" (orders_admin): 管理订单的主页面：上方筛选，下方列表; in viewport
  - toolbar "筛选与工具栏" (filters): 搜索、筛选、排序、导出; in viewport; actions 6/6
  - list "订单列表" (orders): 每行一张订单; in viewport; actions 16/16
```

```text
- search_submit (click / write / region:订单后台 / 筛选与工具栏) 确认筛选
- dialog_save (click / write / region:订单后台 / 编辑订单弹窗) 确认修改
```

脚手架标题与标签固定英文；区域名与动作说明保持开发者写的原文。

工具函数 schema 的描述里也带同样的区域路径，模型在 function calling 层同样看得到。

## 与裁剪 / 探索的关系

- 区域不在视口内 → 区域内普通动作不进 `actions`，页面结构里标「不在视口内」；
  行内动作若指向活跃记录，仍会进入 `offscreenRecordActions`，可执行前自动滚动（见[视口外记录](/guide/offscreen)）；
- 区域还有未展示的动作 → 页面结构里写「还有 N 个动作未展示，可调 `pling_scroll_*`」；
- 区域不在视口内时暴露 `pling_reveal_*`，模型可以先把页面滚过去。

## 边界

- 区域描述会占 token：每个区域一句就够。
- open Shadow DOM 通过组合树继承宿主区域；同源 iframe 在显式共享运行时后共用区域树。closed shadow root 与跨域 iframe 不解析。
- 页面结构默认最多列 24 个区域（`renderPageContext` 的 `maxScopes`），超出会明说还有多少。
- 不要给大列表的每一行都加 `v-scope`；区域用来划“块”，行数据用 `v-record`。

完整可运行案例：本仓库 `cases/026-vue-regions`。
