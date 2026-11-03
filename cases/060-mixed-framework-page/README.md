# 060 · 混合框架页面

一个页面里同时挂载 Vue、React 和原生 JS。三个岛各自保留自己的状态与事件系统，但共享同一个
`PlingPage`：同一份 registry、同一套区域 / 可见性判定，以及右下角唯一一个问答入口。

```bash
pnpm --filter @plingjs/case-060-mixed-framework-page test
pnpm --filter @plingjs/case-060-mixed-framework-page typecheck
pnpm --filter @plingjs/case-060-mixed-framework-page build
```

本地演示：

```bash
pnpm --filter @plingjs/case-060-mixed-framework-page dev -- --host 127.0.0.1 --port 5190 --strictPort
```

打开 Vite 输出的地址（默认 <http://127.0.0.1:5173/demo/>）。页面下半部分是实时快照检查器，可以直接看到模型眼中的同一组
区域、动作和记录；右下角是覆盖整页的问答入口。

| 文件 | 作用 |
| --- | --- |
| `demo/plings.ts` | `createPlingPage()` + 三个 `createPling({ shared: page })` |
| `demo/main.ts` | 分别挂载三个岛，并只创建一个 `vanillaPling.dock()` |
| `src/VueTodoIsland.vue` | Vue 待办：`v-tool` / `v-record` / `v-scope` |
| `src/ApprovalIsland.tsx` | React 审批：`usePlingTool` / `usePlingRecord` / `usePlingScope` |
| `src/vanillaIsland.ts` | 原生 JS 通知：`pling.tool` / `record` / `scope` |
| `test/mixed.test.tsx` | 共享运行时、跨岛执行、单岛卸载、id 冲突与单入口连续操作 |

这个案例证明的是「同一页面、多个框架适配器、一个 Agent 世界」，不是把三种写法强行统一。
动作 id 仍需整页唯一；iframe、Shadow DOM 与远程会话不在本切片范围内。

详细教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)，对外用法见
[`website/concepts/projection-shadow-dom-and-iframes.md`](../../website/concepts/projection-shadow-dom-and-iframes.md)。
