# 记录、区域与状态的 key 命名空间：同名身份，各归各岛

## 1. 介绍

混合框架页面里，同名不只会发生在动作上：

- Vue 列表用 `inbox` 当区域 id；
- React 工单也用 `inbox`；
- 原生通知岛还是 `inbox`；
- 三个岛的第一条数据都叫 `item-1`；
- 三个岛都暴露一个叫 `summary` 的只读状态。

061 解决了动作 id 的冲突。063 把**同一个 `namespace` 配置**扩展到记录、区域与状态 key：

```ts
const vuePling = createVuePling({ shared: page, namespace: "vue" });
const reactPling = createReactPling({ shared: page, namespace: "react" });
const vanillaPling = createVanillaPling({ shared: page, namespace: "vanilla" });
```

岛内代码仍然只写局部名字：

```text
inbox      → vue/inbox
item-1     → vue/item-1
summary    → vue/summary
```

模型看到的是一份不会互相覆盖的页面事实。开发者不需要在业务代码里手写前缀，也不需要为了
混合框架改造 store 或列表组件。

## 2. 快速上手

```bash
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces test
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces dev -- --host 127.0.0.1 --port 5193 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。

验证顺序：

1. 三个岛分别填写并提交一条内容；
2. 查看下方「记录」：应出现 `vue/item-1`、`react/item-1`、`vanilla/item-1`，没有裸 `item-1`；
3. 查看「区域」：应出现三个 `*/inbox`，没有重复的裸 `inbox`；
4. 查看「状态」：`vue/summary`、`react/summary`、`vanilla/summary` 各自记录本岛条数；
5. 在右下角问「三个岛各提交一条」，一个 dock 仍能按完整动作 id 连续操作三个岛。

## 3. 一次配置，四类身份

这一版同时投影四类 key：

| 声明 | 岛内写法 | 共享 registry 里的完整 key |
| --- | --- | --- |
| 动作 | `draft` / `submit` | `vue/draft` / `vue/submit` |
| 记录 | `v-record="note"`，`note.id = "item-1"` | `vue/item-1` |
| 区域 | `v-scope="{ id: 'inbox' }"` | `vue/inbox` |
| 状态 | `useAgentState("summary", ...)` | `vue/summary` |

命名空间只改变**页面身份**，不改变业务数据本身：

- 组件里的 `note.id` 仍是 `item-1`；
- 业务数组、接口返回、Vue / React 的 `key` 都不用改；
- 点击、输入、提交回调完全不动；
- 只有进入 Pling registry / 模型快照的那一份身份带前缀。

## 4. 三种框架里的写法

### Vue

```vue
<script setup lang="ts">
import { ref } from "vue";
import { useAgentState } from "@plingjs/vue";

const notes = ref([{ id: "item-1", text: "第一条" }]);

useAgentState("summary", () => ({
  total: notes.value.length,
  last: notes.value[notes.value.length - 1]?.text ?? null,
}), { description: "Vue 岛当前的草稿条数与最后一条内容" });
</script>

<template>
  <section v-scope="{ id: 'inbox', label: 'Vue 草稿' }">
    <ul>
      <li v-for="note in notes" :key="note.id" v-record="note">{{ note.text }}</li>
    </ul>
  </section>
</template>
```

快照里是 `vue/inbox`、`vue/item-1`、`vue/summary`。

### React

```tsx
const row = usePlingRecord<HTMLLIElement>(ticket);
const scope = usePlingScope<HTMLElement>({ id: "inbox", label: "React 工单" });

usePlingState("summary", () => ({
  total: tickets.length,
  last: tickets[tickets.length - 1]?.text ?? null,
}), { description: "React 岛当前的工单条数与最后一条内容" });

return (
  <section ref={scope}>
    <ul>{tickets.map((ticket) => <li key={ticket.id} ref={row}>{ticket.text}</li>)}</ul>
  </section>
);
```

真实代码里每行是一个子组件，hook 放在子组件中（见 `TicketRow`）。

### 原生 JS

```ts
pling.scope(root, { id: "inbox", label: "原生通知" });
pling.record(row, notice);                 // notice.id === "item-1"
pling.state("summary", () => ({ total: notices.length }));
```

DOM 上的标记同样带命名空间：

```html
<section data-pling-scope="vanilla/inbox">
  <li data-pling-record="vanilla/item-1">第一条</li>
</section>
```

## 5. 行内动作为什么不会指错记录

这是最容易出错的一块。开发者仍写：

```ts
{ id: "remove@item-1", desc: "删除第一条" }
```

框架会同时处理动作头与记录引用：

```text
remove@item-1
  → vue/remove@vue/item-1
```

拆开看：

- `remove@` 是动作模板，补上 `vue/`；
- `item-1` 是记录引用，也补上 `vue/`；
- `rowRefOf()` 仍能按最后一个 `@` 取出记录 `vue/item-1`；
- 折叠行内动作时，`record` 参数填的是 `vue/item-1`，拼回去正好是完整动作 id。

如果引用别的岛，已经带 `/` 的一侧原样保留：

```text
remove@react/item-1          → vue/remove@react/item-1
react/remove@react/item-1    → 原样保留
```

所以跨岛编排可以显式写完整 id，本地动作不需要知道前缀。

## 6. 区域继承与探索动作

`v-scope` 写入 DOM 的 `data-pling-scope` 也带命名空间。之后的 `v-tool` / `v-record` 通过
`closest()` 继承到的是 `vue/inbox`，而不是所有岛共用的 `inbox`。

区域自动生成的两个探索动作同样落在本岛：

```text
pling_reveal_inbox  → vue/pling_reveal_inbox
pling_scroll_inbox  → vue/pling_scroll_inbox
```

快照里的 `scopes[].explore` 指向完整动作 id，执行器不会滚错岛。

## 7. 状态 key 为什么必须一起命名空间化

`registry.expose()` 对重复 key 是 fail-closed：同一个 key 注册第二次会抛
`DUPLICATE_STATE_KEY`。三个岛都写 `useAgentState("summary", ...)` 时，如果不加前缀，
第二个岛挂载就会直接失败。

现在三个 key 在底层分别是：

```text
vue/summary
react/summary
vanilla/summary
```

模型看到三份独立视图，界面不需要把三个岛的计数拼成一个假对象。

## 8. API

三个适配器的 `createPling()` 仍只有同一个配置：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `namespace` | `string` | — | 动作、记录、区域、状态 key 的统一前缀 |

格式：字母或数字开头，只允许字母、数字、`_`、`-`。非法值在创建适配器时直接报错。

规则：

- 动作、记录、区域、状态 key 自动加 `<namespace>/` 前缀；
- 已经带 `/` 的 id 视为完整引用，不重复加前缀；
- 动作里的行引用按「动作头 + 记录引用」分别处理；
- 复合动作 `steps[].action` 在注册时固化为完整 id；
- 区域探索动作、父区域、`resolveScope` 的返回值都会补全；
- `pling_resume_flow` 保留固定 id；
- 适配器实例上的 `registry.get("局部 id")` 自动补全，底层 registry 只认完整 id。

DOM 标记：

```text
data-pling-scope="vue/inbox"
data-pling-record="react/item-1"
data-pling-derived="vanilla/remove@vanilla/item-1"
```

## 9. 实现原理

`@plingjs/dom` 的 `createActionNamespace()`（名称保留，语义已扩展）在 registry 外包一层代理：

```text
适配器声明                   底层 registry
---------                    -------------
bind(id)                     id = ns.action(id)
declareRecord(id)            id = ns.record(id)
declareScope(id)             id = ns.scope(id)
expose(key)                  key = ns.state(key)
```

适配器通过 `getRegistryNamespace(registry)` 拿到同一个投影，用它写 DOM 标记与可见性控制器：

- `data-pling-scope` 必须是完整 id，否则三个岛的区域会互相激活；
- `data-pling-record` 必须是完整 id，否则自动派生动作会拼错行身份；
- `scopes.track()` 必须用完整 scope id，隐藏 / 遮挡裁剪才会各管各岛。

这也是为什么命名空间不能只做在「给模型的文本」上：DOM、观察器与 registry 必须看到同一份身份。

## 10. 测试验证了什么

```bash
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces test
pnpm --filter @plingjs/dom test
```

063 的 4 项集成测试覆盖：

1. 三个岛复用 `inbox` / `summary`，快照与 `isScopeActive("inbox")` 都落成完整身份；
2. 三个岛提交后得到 `vue/item-1`、`react/item-1`、`vanilla/item-1`，互不覆盖；DOM 标记也带前缀；
3. 行内动作 `remove@item-1` 注册为 `vue/remove@vue/item-1`；
4. 一个 dock 用完整动作 id 连续操作三个岛。

`@plingjs/dom` 的单测另外覆盖：

- 两个命名空间同时声明 `t1` / `list` / `counts`，快照同时保留；
- 动作头与记录引用分别补全；
- 自动派生动作的 id 与 `data-pling-derived` 也带命名空间。

## 11. 已知限制

- `v-feedback` 与指引目标的命名空间见 064；本案例只覆盖动作 / 记录 / 区域 / 状态；
- `handoff.steps[].highlight` 与指引目标的命名空间见 064；本案例只覆盖动作 / 记录 / 区域 / 状态；
- 命名空间是适配器级：同一适配器内部的多个业务模块仍要保证局部 id 唯一；
- iframe、Shadow DOM 与远程页面还没有加入同一页面运行时；
- 前缀会增加 id 长度，建议用短而稳定的名字（`vue` / `react` / `vanilla`），不要用整段说明。

## 12. 与其它案例的关系

- `059`：同一业务跨 Vue / React / Vanilla 的动作、记录与错误契约一致；
- `060`：三个框架共享一份页面运行时；
- `061`：动作 id 可以安全复用；
- `062`：跨整页导航保持会话连续；
- `063`：记录、区域与状态 key 也能安全复用；
- `064`：反馈 id、指引目标与 handoff 高亮也进入同一套身份层。
