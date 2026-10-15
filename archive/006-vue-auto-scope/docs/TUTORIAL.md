# 006 · 自动作用域与探索教程

> 本教程针对 `cases/006-vue-auto-scope`。它回答 005 之后最关键的一个质疑：
> **裁剪省了 token，但模型因此「看不见」东西——它会不会像人一样知道该滚动、该去哪里找？**

## 介绍

005 的作用域裁剪有两个硬伤：

1. **要开发者手动维护**：`v-tool` 上写 `scope`，再在页面里 `watchEffect` 调 `setActiveScopes(窗口)`；裁剪逻辑和业务逻辑纠缠。
2. **裁剪之后信息丢失**：模型只看到 27 个动作，不知道还有 64 个被藏起来了，也没有任何办法把它们找出来。

这一版把这两件事都反过来做：

| 005 | 006 |
| --- | --- |
| 开发者手写 `scope` | 在容器上写一次 `v-scope`，子元素**自动继承** |
| 开发者手算「当前窗口」 | `IntersectionObserver` 按**真实可见性**自动激活 |
| 被裁掉 = 不存在 | 快照带元信息 `{ total, visible, hasMore }` |
| 模型没辙 | 框架**自动生成探索动作**：滚动容器、把页面滚到该区域 |

一句话：**裁剪负责省 token，元信息负责让模型知道少了什么，探索动作负责把它找回来。**

## 快速上手

```bash
pnpm --filter @pageelf/case-006-vue-auto-scope dev      # 打开 /demo/
pnpm --filter @pageelf/case-006-vue-auto-scope test     # 26 个用例
pnpm --filter @pageelf/case-006-vue-auto-scope build
```

界面上：右栏面板顶部会列出每个区域的裁剪情况，例如

```
订单列表  orders   可见 20 / 共 84   还有 64 项未展示   探索：pageelf_scroll_orders
```

手工验证路径：把左栏订单表格滚到底 → 面板里「可见 / 共」会实时变化；当全部可见时，滚动探索动作自己消失。

## 详细功能

### 1. `v-scope`：容器级声明，子元素继承

```html
<div class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }">
  <table>
    <!-- 每行的按钮不再需要写 scope -->
    <button v-tool="{ id: `approve@order:${order.id}`, desc: `审批通过订单 ${order.id}` }">审批</button>
  </table>
</div>
```

内部实现（也是本版唯一一处「不那么显然」的地方）：

- `v-scope` 在指令的 **`created`** 钩子里把 `data-pageelf-scope="orders"` 写到容器元素上。
- 为什么是 `created`？因为 Vue 的指令钩子顺序是 **子元素 `mounted` 先于父元素 `mounted`**（post-render 队列），但父元素的 `created` 在子元素 `mounted` 之前就已经执行。写在 `created` 里，子元素声明时才能看到容器。
- `v-tool` 在注册时用 `el.closest('[data-pageelf-scope]')` 找最近容器，并把解析写成**延迟函数**（`Binding.resolveScope`），这样即使某次渲染顺序反过来也不会算错。
- 嵌套容器时，**最近的那个**生效（和 CSS 继承一个直觉）。

显式写 `scope` 仍然有效（005 的用法保留），显式优先于继承。

### 2. 可见性自动裁剪：两个观察面

每个 `v-scope` 容器建两个 `IntersectionObserver`：

| 观察面 | `root` | 决定什么 |
| --- | --- | --- |
| 页面级 | `null`（浏览器视口） | 容器本身在不在屏幕上 → 该作用域是否**活跃** |
| 容器级 | 容器元素 | 容器里的每个动作元素在不在容器可视区 → 该动作是否**暴露** |

于是「作用域是否激活」这件事完全由真实布局决定，不用开发者维护窗口。CSS 滚动、用户拖拽、响应式布局变化，都会自动反映到快照里。

**没有 `IntersectionObserver` 的环境**（jsdom / 老浏览器）退化为「默认全部可见」，不会误藏动作。测试里用一个可控的假观察器驱动（`test/helpers/fake-io.ts`）。

### 3. 快照元信息：让模型知道「少了什么」

```ts
interface ScopeInfo {
  id: string;          // 'orders'
  label?: string;      // '订单列表'
  total: number;       // 84 —— 已声明且可用的动作总数（含没暴露的）
  visible: number;     // 20 —— 此刻暴露的
  hasMore: boolean;    // true
  explore: string[];   // ['pageelf_scroll_orders'] —— 此刻可用的探索动作
}
```

运行时会把这条信息写进给模型的上下文（`src/core/runtime.ts` 的 `renderContext`）：

```
## 有内容未展示的区域
- 「订单列表」(orders)：可见 20 / 共 84，还有 64 项未展示；可调 pageelf_scroll_orders

若目标任务不在上面，先调用探索动作把内容带进可见区，再重新查看动作列表。
```

这也是本项目对「裁剪」这件事的完整回答：**裁剪必须和「可见性元信息 + 探索手段」一起交付，否则就是信息丢失。**

### 4. 自动生成的探索动作

每个 `v-scope` 自动产出两个 `read` 动作：

| 动作 id | 何时可用（动态 `isAvailable`） | 做什么 |
| --- | --- | --- |
| `pageelf_reveal_<id>` | 容器**不在**页面视口里 | `scrollIntoView`，把页面滚到该区域 |
| `pageelf_scroll_<id>` | 容器在视口里 **且** 还有未展示的元素 | 按 `clientHeight` 滚动容器 |

```ts
// scroll 动作的参数
{ direction?: "next" | "prev" }   // 默认 next
```

两个动作都是动态可用的：**用完就自己消失**，不占模型注意力。全部内容可见后，`pageelf_scroll_orders` 会从快照里消失。

### 5. 低保真度：注册期就出声，而不是等模型点了才发现

`v-tool` 写在**自定义组件**上时，指令落在组件的**根元素**上。如果根元素是个包装 `<div>`、真正的 `@click` 在内层 `<button>`，那么 DOM 模拟（`el.click()`）会冒泡上去没人接——**执行"成功"，但没有效果**。

demo 里 `SortToggle` 就是故意留着演示这件事的：

```
面板徽章：            write / low
点面板「运行」：      {"result":{"ok":true,"fidelity":"low","warning":"仅 DOM 模拟，效果未验证"}}
排序按钮文案：        运行前后都是「按金额降序」（确实没生效）
人直接点左栏按钮：    变成「按金额升序」（正常）
```

因为「执行成功但没效果」是最难排查的一类失败，框架在**注册期**就会告警（而不是等人踩坑）：

```
[pageelf] 动作 "toggle_sort" 注册在 <div> 上，且没有提供 run。
  这多半是自定义组件的根元素——DOM 模拟（el.click / 赋值）不会触发内层真正的处理器，动作会「执行成功但没效果」。
  修法一（推荐，就近注入）：v-tool="{ id: 'toggle_sort', desc: '…', run: 你的处理函数 }"
  修法二：把 v-tool 写到组件内层真正的原生元素上（button / a / input）。
```

只在「**推断出来的** `low`」时告警。显式写 `fidelity: 'low'` 表示开发者知情，不吵。

### 6. 完整闭环（测试里就是这么断言的）

```
目标订单在第 2 屏
  → 快照里没有 approve@order:SO-xxxx
  → 但 scopes 里 hasMore = true，且有 pageelf_scroll_orders
  → 调 pageelf_scroll_orders { direction: "next" }
  → IntersectionObserver 回调 → 第 2 屏进入可见区 → 重新快照
  → 目标动作出现 → 调用 → 成功
```

对应 `test/auto-scope.test.ts` 的「探索闭环」一组。另一组覆盖「容器整块在屏幕外 → 行内动作全收回 → 只剩 reveal」。

## API 参考

### `v-scope` 的取值

```ts
type ScopeValue = string | { id: string; label?: string };
```

| 写法 | 说明 |
| --- | --- |
| `v-scope="'orders'"` | 只有 id |
| `v-scope="{ id: 'orders', label: '订单列表' }"` | 带面向模型的区域名（推荐） |

指令钩子：`created` 写 DOM 标记 → `mounted` 声明作用域 + 注册探索动作 + 建立观察器 → `unmounted` 全部回收。

### `v-tool` 的 `ToolOptions`（相对 005 的变化）

| 字段 | 变化 |
| --- | --- |
| `scope` | **可省略**，自动继承最近的 `v-scope` 容器 |
| 其余 | 同 005（`desc` / `id` / `kind` / `action` / `key` / `fidelity` / `run`） |

### `createPageelf(registry?, options?)`

```ts
const pageelf = createPageelf(undefined, {
  // 开发期告警出口，默认 console.warn；生产可传 () => {} 静音，或接到自己的 logger / 调试面板
  onWarn: (message) => myLogger.warn(message),
});
```

### `PageelfElement`

| 成员 | 说明 |
| --- | --- |
| `registry` | 底层注册表 |
| `plugin` | `app.use(pageelf.plugin)` |
| **`scopes`** | `ScopeController`，可见性 / 作用域控制器 |
| `setActiveScopes(scopes)` | 手动通道，与自动通道**并集**生效 |

### `ScopeController`

| 方法 | 说明 |
| --- | --- |
| `declare(el, { id, label? })` | 声明作用域容器，返回解除函数（`v-scope` 内部调用） |
| `track(el, scope)` | 把元素登记进可见性观察，返回解除函数（`v-tool` 内部调用） |
| `isDeclared(scope)` | 该作用域是否已有容器 |
| `isVisible(el)` | 元素此刻是否在容器可视区内（未被观察过的元素默认可见） |
| `isScopeInView(scope)` | 容器此刻是否在页面视口内 |
| `hasMore(scope)` | 该作用域内是否还有没进入可视区的元素 |
| `setVisible(el, visible)` | 手动干预（测试 / 兜底） |
| `setScopeInView(scope, inView)` | 手动干预 |
| `activeScopes()` | 当前活跃作用域集合 |
| `onChange(listener)` | 订阅可见性变化 |
| `destroy()` | 断开全部观察器 |

### `Registry`（本版新增）

| 成员 | 说明 |
| --- | --- |
| `declareScope({ id, label?, explore? })` | 声明作用域元信息，返回解除函数 |
| `setAutoScopes(scopes)` | 自动通道（由 `ScopeController` 驱动） |
| `isScopeActive(scope)` | 手动通道 ∪ 自动通道 |
| `snapshot().scopes` | `ScopeInfo[]` |

### `Binding`（core，本版新增两个可选方法）

| 方法 | 说明 |
| --- | --- |
| `isVisible?()` | 返回 `false` 时该动作不进快照，但仍计入 `total`（这就是 `hasMore` 的来源） |
| `resolveScope?()` | 动态解析作用域，优先于 `descriptor.scope` |

## 设计取舍

- **裁剪 vs 可操作性，是根本张力。** 006 的立场：裁剪可以，但必须同时交付「有多少被裁掉」和「怎么把它们调出来」。只有裁剪、没有元信息的方案，等于让模型瞎着干活。
- **可见性裁剪是 fail-open，声明是 fail-closed。** 判断不了「在不在屏幕里」时默认可见（宁可多给几个动作），但**没声明的东西永远不可用**。
- **搜索 / 筛选通常比滚动更划算。** 滚动是一屏一屏地找；如果页面本来就有搜索框，让模型先搜索（一次动作 + 一次快照）通常比滚动多屏便宜得多。
- **探索动作是 read 且动态可用。** 它们不该需要确认，也不该在没用的时候占用模型的注意力。

## 踩坑：面板不能参与文档高度（v1 真实 bug 与修法）

**现象**：demo 页「滚下去会自动弹回顶部，而且页面基本滚不动」。

**实测**（headless Chrome 量的）：

| | 文档高度 | scrollTop | 面板里的动作数 | 面板高度 |
| --- | --- | --- | --- | --- |
| 初始 | 2238 | 0 | 24 | 2190 |
| 滚到 500px 后 | **816** | **3** | 6 | 768 |

**原因**：一个自咬回路。

```
页面往下滚 → 表格容器离开视口 → 作用域失活 → 20 个行内动作从快照消失
→ 右栏面板从 24 项掉到 6 项 → 面板高度 2190 → 768
→ 文档高度 2238 → 816，只比视口 813 高 3px
→ 浏览器把 scrollTop 夹回 3（"弹回顶部"），此时页面已无处可滚
```

**教训**：**裁剪的触发源（视口）不能反过来影响自己的输出所占据的布局。** 面板是快照的视图，快照又随视口变化——把这三者放进同一个文档流，就必然形成回路。

**修法**（`demo/App.vue`）：把面板变成固定视口高度、自己滚动的列。

```css
.panel-col { position: sticky; top: 24px; height: calc(100vh - 48px); display: flex; }
.panel-col > .panel { flex: 1; min-height: 0; overflow: auto; }
```

修完后同样的测量：文档高度恒为 886，scrollTop 停在真实底部 73，不再回弹。

**注意这不是框架的 bug**：线上动作列表是发给模型的，不渲染进宿主页面。但这说明——**任何把快照渲染成 DOM 的工具（DevTools / 调试面板 / 侧边栏）都必须让这块 UI 脱离文档流或固定高度**，否则就会自己咬自己。这条约束适用于将来所有「面板类」产物。

## 已知限制

- **元素 id 的字符集**：005 起 id 长这样 `approve@order:SO-1001`，含 `@` 和 `:`。OpenAI 的 function name 只接受 `[a-zA-Z0-9_-]`，所以真接模型前需要一层 id ↔ name 映射（探索动作 `pageelf_scroll_orders` 已经避开了这个问题）。
- **只处理容器内的裁剪**，没处理「页面级分页 / 无限加载」——那些更适合用 `navigate` 原语和显式的分页动作表达。
- **`hasMore` 只统计被 `v-scope` 覆盖的元素**；如果开发者自己用别的机制隐藏内容，框架看不见。
- **低保真度只做到「出声 + 标注」，没有做到「变可靠」**。真正的解法还没做，见 `docs/INDEX.md` 未决问题里的 `verify`（后置条件）与「自动定位内层原生元素」两条。
- **可见性判定强依赖真实布局**：在 jsdom 里只能靠假观察器；测试断言的是逻辑正确性，不是浏览器里的真实几何。

## 文件地图

```
src/tool/scope.ts          ★ 新增：ScopeController（可见性 / 探索的引擎）
src/tool/directive.ts      ★ v-scope 指令 + 作用域继承 + 自动探索动作
src/core/registry.ts       ★ declareScope / setAutoScopes / snapshot().scopes
src/core/types.ts          ★ Binding.isVisible / Binding.resolveScope
src/core/runtime.ts        ★ renderContext 里加入「有内容未展示的区域」
src/components/OrderAdmin.vue  改用 v-scope，去掉手写窗口
src/components/ToolPanel.vue   展示每个区域的裁剪情况
test/helpers/fake-io.ts    ★ 可控的 IntersectionObserver 替身
test/auto-scope.test.ts    ★ 继承 / 裁剪 / 元信息 / 探索闭环
```
