# 反馈与指引目标的命名空间：同一条反馈，各归各岛

## 1. 介绍

动作、记录、区域和状态有命名空间之后，还剩两类容易被忽略的页面身份：

- **页面反馈 id**：`v-feedback` 里的 `required`、`validation` 这类名字；
- **指引目标 id**：`v-guide-target` 用来圈出「这一步要看 / 点这里」的元素。

如果一个页面有两个 Vue 岛，两个岛都写 `required` 反馈和 `focus` 指引目标，底层 registry
会把它们当成同一个身份：反馈会去重，指引目标会报 `DUPLICATE_GUIDE_TARGET`，handoff 的高亮
也可能圈到另一个岛。

064 把适配器级 `namespace` 扩展到这两类身份。业务代码仍然只写局部名字：

```text
required  → left/required
focus     → left/focus
```

## 2. 快速上手

```bash
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces test
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces dev -- --host 127.0.0.1 --port 5194 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。

验证顺序：

1. 左右两个岛都直接点「保存」（输入框为空）；
2. 下方「反馈」应同时出现 `left/required` 与 `right/required`，各自带本岛 scope；
3. 点「高亮左岛输入框」，光圈只落在左边；
4. 点「高亮右岛输入框」，光圈只落在右边；
5. 输入内容后保存，左右列表互不影响。

## 3. 命名空间覆盖的第六类身份

适配器的 `namespace` 现在投影这些页面身份：

| 身份 | 岛内写法 | 完整 id / key |
| --- | --- | --- |
| 动作 | `submit` | `left/submit` |
| 记录 | `{ id: "item-1" }` | `left/item-1` |
| 区域 | `{ id: "form" }` | `left/form` |
| 状态 | `useAgentState("summary")` | `left/summary` |
| 反馈 | `v-feedback="{ id: 'required' }"` | `left/required` |
| 指引目标 | `v-guide-target="'focus'"` | `left/focus` |

业务数据本身不变：组件仍然收到 `focus` 的 DOM 元素、`required` 的文案和本地 `submit` 动作。
只有进入 registry、快照与执行器的那份身份带前缀。

## 4. `v-feedback`：id 与 scope 一起补全

```vue
<p
  v-if="error"
  role="alert"
  v-feedback="{ id: 'required', message: error, field: 'text' }"
/>
```

在 `namespace: "left"` 的适配器里，底层得到：

```ts
{
  id: "left/required",
  message: "请先填写审核意见",
  field: "text",
  scope: "left/form",
}
```

反馈去重键包含 scope、字段、级别与消息。由于两个岛分别在 `left/form` 与 `right/form`，
同样的文案可以各自存在；同一区域里显式 `v-feedback` 与 ARIA 自动收集撞车时，显式声明优先，
因此快照里保留开发者写的 `required`，不会变成自动生成的 `aria_feedback_*`。

## 5. `v-guide-target` 与 handoff 高亮

```vue
<input v-guide-target="'focus'" />

<button v-tool="{
  id: 'verify',
  desc: '请本人核对',
  handoff: {
    reason: '这一步需要本人确认高亮位置',
    steps: [
      { text: '确认光圈落在本岛输入框', highlight: 'focus' },
      { text: '再确认本岛保存按钮', highlight: 'submit' },
    ],
  },
}" />
```

`v-guide-target` 登记为 `left/focus`。绑定 handoff 时，`highlight` 也会像复合动作的
`steps[].action` 一样固化成完整 id：

```text
focus   → left/focus
submit  → left/submit
```

这一步必须发生在注册期，因为执行器在共享页面里拿到的是**页面级 registry**，它不知道当前步骤
来自哪个岛。把局部 id 留到执行时再猜前缀，就会高亮错岛。

## 6. 查询与运行路径

适配器实例会自动补全局部名字，页面级 registry 只认完整 id：

```ts
left.registry.markGuideTarget("focus", "waiting");       // true
page.registry.markGuideTarget("left/focus", "idle");     // true
page.registry.markGuideTarget("focus", "idle");          // false
```

`getRegistryNamespace()` 也提供 `feedback()` / `guide()` 两个投影，供适配器作者写 DOM 标记或调试面板。

## 7. 实现原理

`@plingjs/dom` 的 registry 代理新增三条路径：

```text
declareFeedback(feedback)       id = ns.feedback(id)
                                 scope = ns.scope(scope)
declareGuideTarget(id)          id = ns.guide(id)
markGuideTarget(id)             id = ns.guide(id)
```

`bind()` 同时把 `handoff.steps[].highlight` 按动作身份补全。已带 `/` 的跨岛完整 id 原样保留。

## 8. API

| 入口 | 说明 |
| --- | --- |
| `createPling({ namespace })` | 一个适配器实例的统一前缀 |
| `registry.declareFeedback()` | 反馈 id 与 scope 自动补全 |
| `registry.declareGuideTarget()` / `markGuideTarget()` | 指引目标自动补全 |
| `binding.handoff.steps[].highlight` | 绑定时固化为完整动作 / 指引目标 id |
| `getRegistryNamespace(registry).feedback()` / `.guide()` | 适配器侧投影 |

## 9. 测试验证了什么

```bash
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces test
pnpm --filter @plingjs/dom test
pnpm --filter @plingjs/vue test
```

064 的 4 项测试覆盖：

1. 两个岛复用 `required`，快照里分别是 `left/required` 与 `right/required`；
2. `v-guide-target` 分别登记为 `left/focus` / `right/focus`，裸 `focus` 查不到；
3. handoff 请求里的高亮步骤带本岛完整 id；
4. 两个岛的动作与业务列表各自独立。

## 10. 已知限制

- 适配器语法目前只有 Vue 提供 `v-feedback` / `v-guide-target`；React / 原生 JS 仍可直接使用 registry API，后续再补声明级糖；
- iframe、Shadow DOM 与跨标签页仍不在同一份页面身份里；
- 命名空间仍是适配器级，同一个适配器内部的多个业务模块需要保证局部 id 唯一。

## 11. 与其它案例的关系

- `061`：动作 id 可以安全复用；
- `063`：记录、区域与状态 key 可以安全复用；
- `064`：反馈 id、指引目标与 handoff 高亮也进入同一套身份层。
