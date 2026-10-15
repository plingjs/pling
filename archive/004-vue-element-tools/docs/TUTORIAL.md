# 004 · 元素级 `v-tool` 声明教程

> 本教程针对 `cases/004-vue-element-tools`。这一版**定下了主路径**：把能力声明贴在交互元素上，像 `@click` 一样。

## 介绍

003 已经把「注入」做成了低成本写法，但改造点仍然落在每个函数上。004 换了个角度：

> 用户能操作的东西，本来就是**界面上的元素**。那就把声明贴在元素上。

```html
<button @click="addTodo" v-tool="{ id: 'add_todo', desc: '把输入框内容添加为一条待办' }">添加</button>
```

心智模型是一句话：

```
tool ≈ 给元素的 @click 加一个「名字 + 说明」
```

- `@click` 说：点这个元素时执行 X
- `v-tool` 说：这个元素对 agent 来说叫什么、能做什么

## 快速上手

```bash
pnpm --filter @pageelf/case-004-vue-element-tools dev      # 打开 /demo/
pnpm --filter @pageelf/case-004-vue-element-tools test     # 18 个用例
pnpm --filter @pageelf/case-004-vue-element-tools build
```

界面上：左栏是**存量风格的 todo 应用**（`<script setup>` 里是普通函数），右栏是**自动**从 `v-tool` 收集出来的工具面板。

## 详细功能

### 1. 开发者的全部改动

```html
<input v-model="draft" @keydown.enter="addTodo"
  v-tool="{ id: 'draft_input', desc: '待办内容输入框：输入后点“添加”按钮' }" />

<button @click="addTodo" v-tool="{ id: 'add_todo', desc: '把输入框内容添加为一条待办' }">添加</button>

<li v-for="item in visible" :key="item.id">
  <input type="checkbox" :checked="item.done" @change="toggleTodo(item.id)"
    v-tool="{ id: `toggle@${item.id}`, desc: `切换“${item.text}”的完成状态` }" />
  <button @click="removeTodo(item.id)"
    v-tool="{ id: `remove@${item.id}`, desc: `删除待办“${item.text}”`, kind: 'danger' }">删除</button>
</li>
```

**`<script setup>` 里的业务代码一行没动。** 每元素只加一个 `v-tool`。

### 2. 参数消失了

这是这一版最重要的认知转变。003 里 `add_todo` 有一个参数 `text`；004 里没有：

```
"添加一条待办" = 对输入框 type("内容") + 对按钮 click()
```

也就是说，**业务流程 = 元素级原子操作的组合**，而不是「往一个函数里塞参数」。这正是最早定下的「UI 原子操作」信条在代码里的样子：原语只有 `click` / `type` / `select` / `scroll` / `navigate`，组合方式就是人在界面上的操作顺序。

### 3. 默认 DOM 模拟，不可靠就地注入

声明贴在元素上之后，执行有两条路：

- **默认：DOM 模拟**——元素本来就有 `@click` / `v-model` 绑定，框架去点它、去填它。适用面广，但 002 已经证明它只对「原生元素 + 直接绑定」可靠。
- **升级：就地注入**——把已有函数交给 `run`，框架直接调它，保证触发。

```html
<button @click="completeAll" v-tool="{ id: 'complete_all', desc: '全部标记为已完成', run: completeAll }">全部完成</button>
```

### 4. 自动化带来的两件事

- **面板自动生成**：右栏不需要维护对照表，`v-tool` 出现就出现，组件卸载就消失。
- **不兜底**：未声明的元素在快照里根本不存在，模型调它只会拿到 `ACTION_NOT_FOUND`。

## API 参考

### `createPageelf(registry?)`

```ts
const pageelf = createPageelf();
app.use(pageelf.plugin);          // 注册 v-tool 指令 + provide
const pageelf = usePageelf();     // 组件内取用
```

| 成员 | 说明 |
| --- | --- |
| `registry` | 底层注册表（core） |
| `plugin` | `app.use(pageelf.plugin)` |
| `usePageelf()` | 组件内取到当前实例；不在 plugin 下会抛错 |

### `v-tool` 的取值：`ToolOptions | ToolOptions[]`

本版 `ToolOptions`：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `desc` | `string` | 必填 | 给 agent 的说明 |
| `id` | `string` | 自动生成 | 稳定 id；列表项建议显式给 |
| `kind` | `"read" \| "write" \| "danger"` | `write` | 风险等级，fail-closed |
| `action` | `"click" \| "fill"` | 自动推断 | 覆盖动作类型 |
| `run` | `(value?) => void` | — | 注入行为，保证触发 |

推断规则：`<select>` → `select`；`<textarea>` → `type`；`<input>`（非 checkbox/radio）→ `type`；其余 → `click`。

### 常用原语组合

| 意图 | 组合 |
| --- | --- |
| 新增待办 | `draft_input.type("买牛奶")` → `add_todo.click()` |
| 完成第 3 条 | `toggle@t3.click()` |
| 删除第 3 条 | `remove@t3.click()`（`danger`，需要确认） |
| 只看未完成 | `filter:active.click()` |

## 已知限制

- 元素级声明解决了「改哪里」，但**改多少处**依然是每元素一行；一个有 100 行数据的表格就是 100 行 × N 个按钮——这是 005 的「action 爆炸」。
- 列表项 id 要开发者自己保证唯一（`toggle@${item.id}`）。
- 没有 `press`，回车提交只能靠 `@keydown.enter` 背后的原生事件被 DOM 模拟碰巧触发。

## 下一步

`cases/005-vue-order-admin`（把这三个真实风险做成场景并给出解法）。
