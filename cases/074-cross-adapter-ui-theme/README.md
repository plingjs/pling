# 074 · 跨适配器 UI 契约

Vue、React 和原生 JS 的问答入口共用同一套语言目录、主题 token 与 class hook。这个案例不比较
三套组件长得是否一样，而是钉住它们对开发者作出的同一份承诺：

- 省略 `ui` 时三端都从英文开始；
- `ui.setLocale()` 原地切换，不重挂载；
- `light / dark / auto` 与品牌 token 生成同一组 `--pling-*` CSS 变量；
- `classNames` 的四个槽位在三端都落在对应表面；
- 自定义语言缺 key 时统一回退英文。

```bash
pnpm --filter @plingjs/case-074-cross-adapter-ui-theme test
pnpm --filter @plingjs/case-074-cross-adapter-ui-theme typecheck
```

该案例是契约回归，不是新的发布包。业务文案仍由应用自己的 i18n 管理；框架只翻译
`@plingjs/ui` 中稳定的 message key。

详细用法与原理见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)，Vue 侧的完整手工演示见
[`cases/071-vue-english-ui`](../071-vue-english-ui/README.md)。
