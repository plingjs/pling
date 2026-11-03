# 动作 id 命名空间：同名动作，各归各岛

## 1. 介绍

混合框架页面里，不同团队很可能都写出了 `draft`、`submit`、`save` 这种局部名字。它们在自己的岛上
完全合理，但一旦共享同一个 registry，就会撞 id。

手动给每个动作加 `vue_` / `react_` 前缀既啰嗦，又容易漏。`061` 的做法是把命名空间放在**适配器**
这一层：

```ts
const vuePling = createVuePling({ shared: page, namespace: "vue" });
const reactPling = createReactPling({ shared: page, namespace: "react" });
const vanillaPling = createVanillaPling({ shared: page, namespace: "vanilla" });
```

之后岛内继续写：

```ts
{ id: "draft", desc: "填写内容", action: "fill" }
{ id: "submit", desc: "提交内容" }
```

模型看到的是：

```text
vue/draft
vue/submit
react/draft
react/submit
vanilla/draft
vanilla/submit
```

一处配置，岛内所有动作自动加前缀。开发者不需要逐个改动作，也不会把命名空间散落在业务代码里。

## 2. 快速上手

```bash
pnpm --filter @plingjs/case-061-mixed-framework-namespaces test
pnpm --filter @plingjs/case-061-mixed-framework-namespaces dev -- --host 127.0.0.1 --port 5191 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。

验证：

1. 三个岛的输入框都声明为局部 `draft`，按钮都声明为局部 `submit`；
2. 下方快照只出现 `vue/draft`、`react/draft`、`vanilla/draft` 等完整 id；
3. 分别填写并提交三个岛，内容不会串到别的岛；
4. 回到 Vue 岛点「一键示例」，复合动作先 `vue/draft` 再 `vue/submit`；
5. 右下角问「三个岛各提交一条」，一个 dock 可以按完整 id 连续操作三个岛。

## 3. 工作原理

`createPlingPage()` 仍然只有一份底层 registry。适配器拿到 `namespace` 后，在注册表外面包一层薄薄的
动作命名空间：

```text
岛内代码                   底层 registry
-------                    -------------
draft          ───────▶    vue/draft
submit         ───────▶    vue/submit
steps: draft   ───────▶    steps: vue/draft
```

061 当时只改动作 id，不改：

- 业务元素的点击 / 输入处理；
- `desc`、`kind`、`confirm`、`params` 等声明；
- 记录 id、区域 id、状态 key（这三类已在 063 接入同一个命名空间）；
- 适配器自己的生命周期。

命名空间使用 `/` 分隔，和常见 package / 路径写法一致。它不会干扰行内动作对记录 id 的解析：

```text
vue/remove@v1  →  template: vue/remove@, record: v1
```

## 4. 岛内代码完全不感知前缀

### Vue

```ts
const draftTool = {
  id: "draft",
  desc: "填写 Vue 岛的草稿内容",
  action: "fill",
};

const submitTool = {
  id: "submit",
  desc: "保存 Vue 岛输入框里的草稿",
  available: () => (draft.value.trim() ? true : "输入框为空"),
};
```

模板仍写 `v-tool="draftTool"`。Vue 侧不需要知道最终 id 是 `vue/draft`。

### React

```tsx
const draftTool = usePlingTool<HTMLInputElement>({
  id: "draft",
  desc: "填写 React 岛的工单内容",
  action: "fill",
});

const submitTool = usePlingTool<HTMLButtonElement>({
  id: "submit",
  desc: "提交 React 岛输入框里的工单",
});
```

### 原生 JS

```ts
pling.tool(input, {
  id: "draft",
  desc: "填写原生 JS 岛的通知内容",
  action: "fill",
});

pling.tool(button, {
  id: "submit",
  desc: "发布原生 JS 岛输入框里的通知",
});
```

## 5. 查询动作的两种方式

页面级 registry 只认识完整 id：

```ts
page.registry.get("vue/draft"); // Binding
page.registry.get("draft");     // undefined
```

适配器实例知道自己的命名空间，所以本地查询会自动补全：

```ts
vuePling.registry.get("draft")?.descriptor.id; // "vue/draft"
```

如果 id 已经带 `/`，会原样交给底层，因此跨岛引用可以写完整 id：

```ts
reactPling.registry.get("vue/submit");
```

## 6. 复合动作也会跟着命名空间走

Vue 岛的「一键示例」声明为：

```ts
const quickTool = {
  id: "quick",
  desc: "用示例草稿自动完成填写和保存",
  steps: [
    { action: "draft", args: { text: "来自 Vue 复合动作的示例草稿" } },
    { action: "submit" },
  ],
};
```

框架在注册时就把步骤固化成：

```text
vue/quick
  ├─ vue/draft
  └─ vue/submit
```

这一点很关键：真正执行流程的 dock 可能挂在别的适配器上。如果步骤保留局部 `draft`，执行器就会按
当前 dock 的命名空间去找，结果跑到 `vanilla/draft`。绑定时固化完整 id 后，流程永远落在正确的岛。

需要跨岛编排时，直接写完整 id：

```ts
steps: [{ action: "react/submit" }]
```

## 7. API

三个适配器的 `createPling()` 都新增：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `namespace` | `string` | — | 动作 id 前缀；省略则不命名空间化 |

格式：字母或数字开头，只允许字母、数字、`_`、`-`。非法值在创建适配器时直接报错。

规则：

- 所有经该适配器注册的动作自动加 `<namespace>/` 前缀；
- 已经带 `/` 的 id 视为完整 id，不重复加前缀；
- `pling_resume_flow` 保留固定 id，执行器仍能接管；
- 复合动作的 `steps[].action` 在注册时固化；
- `registry.get("局部 id")` 在适配器实例上自动解析，底层 registry 需要完整 id。

061 只覆盖**动作 id**。当前框架已把记录 / 区域 / 状态 key 纳入同一个命名空间，见
`cases/063-mixed-framework-key-namespaces`。

## 8. 测试验证了什么

```bash
pnpm --filter @plingjs/case-061-mixed-framework-namespaces test
```

4 项集成测试：

1. 三个岛复用局部 `draft` / `submit`，快照只有完整 id；输入为空时 `submit` 正确落在 `unavailable`；
2. 同一个执行器按命名空间分别填写、提交三个岛；
3. Vue 复合动作的局部步骤仍落在 `vue/`，不会跑到其他岛；
4. 一个 dock 用完整 id 连续操作三个岛。

另有 `packages/dom/test/namespace.test.ts` 钉住注册、查询、复合步骤、续跑动作与非法 namespace。

## 9. 已知限制

- 命名空间是**适配器级**的，同一适配器内的多个业务模块仍需自己保证局部 id 唯一；
- 本案例只演示动作 id；记录 / 区域 / 状态 key 的扩展见 063；
- `handoff.steps[].highlight` 的自动补全见 064；本案例只覆盖动作 id；
- iframe、Shadow DOM 与远程页面尚未加入同一页面运行时；
- 命名空间会增加 id 长度，建议用短而稳定的业务名，不要用整段说明。

## 10. 与其它案例的关系

- `060`：证明三个框架可以共享一份页面运行时；
- `061`：证明共享运行时之后，局部动作 id 可以安全复用；
- `059`：证明同一业务跨适配器的动作、记录与错误契约一致。
