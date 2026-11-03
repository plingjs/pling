# 066 · 同源 iframe 页面投影

父页面与同源 iframe 各挂一个 Vue 岛。父页面创建 `PlingPage`，通过
`sharePlingPageWithFrame()` 显式共享给 iframe；子页面用
`waitForPlingPageFromParent()` 取到同一个运行时，再以 `namespace: "frame"` 接入。

验证点：

- 父页面执行器可以直接调用 `frame/*` 动作；
- iframe 内的区域、动作、反馈仍保持本岛身份；
- 可见性 / 遮挡 / 存在感使用投影后的父页面坐标；
- 子页面不覆盖父页面的页面身份（先写者拥有）；
- 跨域 iframe 不自动共享，仍按独立页面处理。

运行：

```bash
pnpm --filter @plingjs/case-066-vue-iframe-projection dev
```

打开 `http://127.0.0.1:5286/demo/`。教程见 `docs/TUTORIAL.md`。
