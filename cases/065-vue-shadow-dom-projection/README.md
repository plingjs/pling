# 065 · Shadow DOM 页面投影

同一个审核组件挂两次：一次在主文档，一次挂在 `ShadowRoot` 里。两侧都写局部的
`draft` / `submit` / `required` / `focus`，适配器的命名空间把它们分成
`page/*` 与 `shadow/*`。

这个案例验证的不是「shadow 里的按钮能被点到」——那部分原生 DOM 本来就支持；
真正需要框架补的是：

- 宿主 `v-scope` 能穿过 shadow 边界被子元素继承；
- `document.elementFromPoint` 命中宿主时，不会被误判成遮罩；
- 反馈自动收集与 DOM 顺序扫描能进入打开的 shadow root；
- 一个共享执行器仍能连续操作两个岛。

运行：

```bash
pnpm --filter @plingjs/case-065-vue-shadow-dom-projection dev
```

打开 `http://127.0.0.1:5285/demo/`。完整说明见 `docs/TUTORIAL.md`。
