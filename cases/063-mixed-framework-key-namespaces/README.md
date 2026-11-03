# 063 · 记录 / 区域 / 状态 key 命名空间

混合框架页面里，三个岛不仅可能复用同一个动作名，也会复用 `inbox` 区域、`item-1` 记录和
`summary` 状态。061 只给动作 id 加了命名空间；063 把同一层 `namespace` 扩展到记录、区域与
状态 key，整页身份不再互相覆盖。

```ts
const vuePling = createVuePling({ shared: page, namespace: "vue" });
const reactPling = createReactPling({ shared: page, namespace: "react" });
const vanillaPling = createVanillaPling({ shared: page, namespace: "vanilla" });
```

模型看到的完整身份：

```text
vue/inbox          react/inbox          vanilla/inbox
vue/item-1         react/item-1         vanilla/item-1
vue/summary        react/summary        vanilla/summary
vue/remove@vue/item-1
```

```bash
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces test
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces typecheck
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces build
```

本地演示：

```bash
pnpm --filter @plingjs/case-063-mixed-framework-key-namespaces dev -- --host 127.0.0.1 --port 5193 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。三个岛都使用局部 `inbox` / `item-1` / `summary`；
提交后下方快照会分别显示 `vue/item-1`、`react/item-1`、`vanilla/item-1`，状态也不再因重复 key
而报错。详细说明见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。

反馈 id 与指引目标的同名隔离见 [`064`](../064-vue-feedback-guide-namespaces/README.md)。

| 文件 | 作用 |
| --- | --- |
| `demo/plings.ts` | 三个适配器分别设 `namespace: "vue" / "react" / "vanilla"` |
| `src/VueDraftIsland.vue` | `v-scope="inbox"` + `v-record` + `useAgentState("summary")` |
| `src/ReactTicketIsland.tsx` | `usePlingScope("inbox")` + `usePlingRecord` + `usePlingState("summary")` |
| `src/vanillaIsland.ts` | `pling.scope("inbox")` + `pling.record` + `pling.state("summary")` |
| `test/mixed.test.tsx` | 同名记录 / 区域 / 状态、DOM 标记、行内动作引用与一个 dock 连续操作 |
