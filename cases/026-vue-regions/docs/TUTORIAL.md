# 区域语义：让模型先看懂页面结构

> 目标读者：页面已经有动作（`v-tool`），但模型经常在“同名 / 近义按钮”之间选错的人。
> 前置：案例 016（`v-record`）、主教程 [`docs/GUIDE.md`](../../../docs/GUIDE.md) §4.2、
> 设计记录 [`docs/PERCEPTION-01.md`](../../../docs/PERCEPTION-01.md) §25。

## 介绍

### 问题：模型知道“有哪些工具”，却不知道“页面长什么样”

早期接入后，模型拿到的是一张扁平的动作清单：

```text
- search_submit：确认筛选（提交输入的关键词）
- dialog_save：确认修改（保存备注并关闭弹窗）
```

人不会这样理解页面。人先看布局：上面是工具栏，下面是列表，弹窗盖在上面；
然后在**相关的那一块**里找按钮。模型没有“看布局”的能力，说明写得再像也会混：

- 两个按钮都叫「确认」；
- 一个在工具栏，一个在编辑弹窗；
- 一个提交筛选，一个保存这一条。

只靠 `description` 区分，等于让模型在一堆长句里做语义比对；页面一复杂就会选错。

### 这一版的答案：区域声明

在**容器**上写一句“这块是干什么的”：

```vue
<section v-scope="{ id: 'orders_admin', label: '订单后台', role: 'page',
                    description: '管理订单的主页面：上方筛选，下方列表' }">
  <p v-scope="{ id: 'filters', label: '筛选与工具栏', role: 'toolbar',
                description: '搜索、筛选、排序、导出；这里的「确认筛选」只提交筛选条件' }">
    ...
  </p>

  <div v-scope="{ id: 'orders', label: '订单列表', role: 'list',
                  description: '每行一张订单；行内动作只对可见行开放' }">
    ...
  </div>
</section>
```

框架会把这些声明按 DOM 层级还原成一棵**页面结构树**，自动放进模型的系统上下文；
每条动作的标签里也会带上从外到内的区域路径：

```text
区域:订单后台 / 筛选与工具栏
区域:订单后台 / 订单列表
区域:订单后台 / 编辑订单弹窗
```

### 三条设计原则

1. **只声明，不接线**：业务不认识 agent，也不需要知道“页面结构”会被谁消费。
2. **零到一行**：不写 `role` / `description` 也能用（原来的 `v-scope` 照样裁剪、探索）；
   写了只是让模型更懂这块区域。
3. **结构不参与权限**：`role` 只影响描述与排序，不会让动作变得更危险或更安全；
   能不能点仍然由 `kind` / `confirm` / `available` 决定。

## 快速上手

```bash
pnpm --filter @plingjs/case-026-vue-regions dev
# http://localhost:5173/demo/
```

1. 打开右上角「演示控制台」，看「模型看到的页面结构」；
2. 点浮窗里的「编辑 SO-1002 的备注（弹窗）」；
3. 控制台里多出一个「弹窗」子区域，动作路径变成
   `dialog_save → 订单后台 / 编辑订单弹窗`；
4. 关掉弹窗，再看「动作的区域路径」：工具栏的 `search_submit` 指向
   `订单后台 / 筛选与工具栏`。

## 详细功能

### 1. `v-scope` 的字段

| 字段 | 类型 | 作用 | 省略时 |
| --- | --- | --- | --- |
| `id` | `string` | 区域 id，同时写进 `data-pling-scope` 供子元素继承 | 必填 |
| `label` | `string` | 面向模型/人的区域名，如「订单列表」 | 用 `id` |
| `role` | `RegionRole` | 结构角色：`page` / `header` / `nav` / `main` / `aside` / `section` / `form` / `dialog` / `toolbar` / `list` / `footer` | 显示为「区域」 |
| `description` | `string` | 这块区域是干什么的（会进提示词） | 不写 |
| `parent` | `string` | 显式父区域；用于弹窗 / 传送门挂到 `body` 的情况 | 自动取最近的祖先 `v-scope` |

字符串简写仍然有效：

```vue
<div v-scope="'orders'">…</div>
```

等价于 `{ id: 'orders' }`。只有需要区域语义时才写对象。

### 2. 层级是自动的，弹窗要显式接

`v-scope` 默认从 DOM 找最近的祖先区域：

```vue
<section v-scope="{ id: 'page', role: 'page' }">
  <div v-scope="{ id: 'toolbar', role: 'toolbar' }">…</div> <!-- parent = page -->
</section>
```

弹窗经常通过 `<Teleport>` 挂到 `body`，DOM 里不再有页面祖先。这时写 `parent`：

```vue
<div v-scope="{ id: 'edit_dialog', role: 'dialog', parent: 'orders_admin' }">
```

不写会变成根区域（仍然可用，只是页面树里少一条父子关系）。

### 3. 页面顺序 = DOM 顺序

适配器按 DOM 里的位置给每个区域报 `order`，快照按它排序。
所以上下文里的区域树和用户看到的页面顺序一致，不用开发者手写 `sort`。
父区域一定在子区域前面（`compareDocumentPosition` 的天然顺序）。

### 4. 区域与裁剪 / 探索的关系

- 区域**不活跃**（滚出视口）时，区域内的动作不进快照；
- 区域还有未展示的动作时，页面结构里会写「还有 N 个动作未展示，可调 `pling_scroll_*`」；
- 区域**不在视口内**时会写「不在视口内」，并暴露 `pling_reveal_*`。

模型因此能按人的方式工作：先看区域，再决定滚到哪儿、在哪个区域里找。

### 5. 提示词里长什么样

`@plingjs/agent` 的 `renderPageContext()` 会在动作清单前插入：

```text
## 页面结构（区域）
动作标签里的「区域」指向这里；同名 / 近义动作按所在区域判断，先在最相关的区域里找。
- 页面「订单后台」(orders_admin)：管理订单的主页面……；在视口内
  - 工具栏「筛选与工具栏」(filters)：搜索订单、按状态筛选……；在视口内；动作 6/6
  - 列表「订单列表」(orders)：每行一张订单……；在视口内；动作 16/16
  - 侧栏「业务审计」(activity)：业务侧记录的最近操作……；在视口内
```

工具 schema 的 `description` 也会带同样的区域路径，模型在 function calling 层面同样看得到。

> 页面结构最多列 24 个区域（`renderPageContext(snapshot, { maxScopes })`），
> 超出会明说「还有 N 个区域没有列出」，不会静默截断。

## API 参考

### `v-scope`

```ts
type RegionRole =
  | "page" | "header" | "nav" | "main" | "aside" | "section"
  | "form" | "dialog" | "toolbar" | "list" | "footer";

type ScopeValue =
  | string
  | {
      id: string;
      label?: string;
      description?: string;
      role?: RegionRole;
      parent?: string;
    };
```

### 快照

`registry.snapshot().scopes` 每项新增：

```ts
interface ScopeInfo {
  id: string;
  label?: string;
  description?: string;
  role?: RegionRole;
  parent?: string;
  depth: number;       // 根 = 1
  active: boolean;     // 此刻在视口内 / 被手动激活
  order?: number;      // 页面阅读顺序
  total: number;
  visible: number;
  hasMore: boolean;
  explore: string[];
}
```

`snapshot.actions` 每项新增：

```ts
scopePath?: string[];  // 从外到内，label 优先、没有 label 用 id
```

### 上下文

```ts
renderPageContext(snapshot, { maxScopes: 24 });
```

## 验证

```bash
pnpm --filter @plingjs/case-026-vue-regions test
```

关键用例：

- `test/regions.test.ts`
  - 区域树：`orders_admin → filters / orders / activity`，角色、说明、层级、页面顺序都对；
  - 动作路径：`search_submit` 指向「订单后台 / 筛选与工具栏」；
  - 弹窗：打开后 `dialog_save` 指向「订单后台 / 编辑订单弹窗」，验证 `parent` 显式接回；
  - 提示词：自动包含页面结构与两条不同的区域路径。
- `packages/vue/test/regions.test.ts`
  - 框架级：`v-scope` 的 role / description / 自动父区域；
  - 提示词里两个「确认」靠区域路径区分。
- `packages/core/test/scopes.test.ts`
  - 父链 / 深度 / 顺序 / `scopePath` 的纯内核行为。

## 已知限制

- **角色不参与权限**：`role: 'dialog'` 不会自动禁用底层动作；层叠仍靠 `inert` / 命中测试。
- **描述会占 token**：每个区域一句就够，不要把整段业务文档塞进 `description`。
- **跨 iframe / Shadow DOM** 暂不解析（与现有可见性判定同一边界）。
- **动态区域**：`v-scope` 的字段变化会重新登记；大列表里不要给每一行都加区域。
- `maxScopes` 默认 24；区域特别多时请合并，而不是靠调大上限。
