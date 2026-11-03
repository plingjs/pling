# 061 · 动作 id 命名空间

三个岛都在自己的代码里使用 `draft` / `submit`。通过适配器的 `namespace`，框架自动把它们落成
`vue/draft`、`react/draft`、`vanilla/draft`，整页没有重名，也不需要给每个动作手写业务前缀。

```bash
pnpm --filter @plingjs/case-061-mixed-framework-namespaces test
pnpm --filter @plingjs/case-061-mixed-framework-namespaces typecheck
pnpm --filter @plingjs/case-061-mixed-framework-namespaces build
```

本地演示：

```bash
pnpm --filter @plingjs/case-061-mixed-framework-namespaces dev -- --host 127.0.0.1 --port 5191 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。三个岛输入框和按钮的局部 id 完全相同；下方快照检查器显示的是
带命名空间的完整 id。

| 文件 | 作用 |
| --- | --- |
| `demo/plings.ts` | 三个适配器分别设 `namespace: "vue" / "react" / "vanilla"` |
| `src/VueDraftIsland.vue` | Vue 的 `draft` / `submit` / `quick` 复合动作 |
| `src/ReactTicketIsland.tsx` | React 的 `draft` / `submit` |
| `src/vanillaIsland.ts` | 原生 JS 的 `draft` / `submit` |
| `test/mixed.test.tsx` | 完整 id、跨岛执行、复合步骤、一个 dock 连续操作 |

本案例只演示**动作 id**。当前框架的同一个 `namespace` 已经扩展到记录 / 区域 / 状态 key，
见 [`cases/063-mixed-framework-key-namespaces`](../063-mixed-framework-key-namespaces/README.md)；
详细说明见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
