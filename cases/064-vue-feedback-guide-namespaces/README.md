# 064 · 反馈 id 与指引目标命名空间

两个 Vue 岛使用同一个审核组件，业务代码都写局部 `required` 反馈、`focus` 指引目标和
`submit` 动作。适配器的 `namespace` 把它们分别落成 `left/*` 与 `right/*`，共享页面运行时里
不会互相覆盖，handoff 的最后一步也不会圈错岛。

```ts
const left = createPling({ shared: page, namespace: "left" });
const right = createPling({ shared: page, namespace: "right" });
```

模型与 registry 看到的完整身份：

```text
left/required        right/required        反馈 id
left/focus           right/focus           指引目标
left/submit          right/submit          动作
left/verify          right/verify          handoff 动作
left/verify 的步骤    highlight: left/focus
right/verify 的步骤   highlight: right/focus
```

```bash
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces test
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces typecheck
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces build
```

本地演示：

```bash
pnpm --filter @plingjs/case-064-vue-feedback-guide-namespaces dev -- --host 127.0.0.1 --port 5194 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。两个岛分别点一次空的「保存」，下方快照会出现
`left/required` 与 `right/required`；「高亮左岛/右岛输入框」使用完整指引目标 id。

| 文件 | 作用 |
| --- | --- |
| `demo/main.ts` | 一份 `createPlingPage()`，两个 `namespace` 适配器 |
| `src/ReviewIsland.vue` | 同一组件复用 `required` / `focus` / `submit` |
| `demo/Inspector.vue` | 实时快照与跨岛指引目标高亮 |
| `test/namespaces.test.ts` | 反馈、指引目标、handoff 高亮与业务隔离 |
