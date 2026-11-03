# English-first UI：语言、主题与品牌 token

> 对应框架能力：`@plingjs/ui` + Vue 的 `createPling({ ui })`。
> 目标：让 Pling 自己的界面默认英文、可运行时切换中文、支持明暗主题，并允许企业用很少的 token 做品牌化。

## 1. 这个案例解决什么

前面所有案例的聊天窗口都默认中文。要做国际化的开源框架，这不够：

- **默认值必须是英文**，否则英文项目接入后第一眼就是中文按钮。
- 中文项目不能被牺牲：入口写一行 `ui: { locale: "zh-CN" }` 就应该恢复中文。
- 用户可能在设置里随时切语言 / 主题，不能要求刷新页面。
- 企业只想改主色和圆角，不应该 fork 整个组件。
- 业务文案（例如 `Today`）不属于框架，不能被框架“顺手翻译”。

这个案例用一个最小 Todo 页面演示以上五条。业务组件只有 `src/TodoApp.vue`，
聊天入口仍然是一个 `<AgentDock />`。

## 2. 快速上手

### 2.1 运行

```bash
pnpm install
pnpm --filter @plingjs/case-071-vue-english-ui dev
```

不需要模型也能验证界面能力。想试聊天，把 `.env.example` 复制成 `.env.local` 并填模型配置。

### 2.2 三步接入

```ts
import { createPling } from "@plingjs/vue";

const pling = createPling({
  ui: {
    locale: "en-US",
    theme: { mode: "light", tokens: { colorPrimary: "#2e9df7", radiusLg: "16px" } },
    classNames: { launcher: "demo-brand-launcher" },
  },
});
```

业务页面只放一个标签：

```vue
<AgentDock :quick="['Add a task called Read one chapter']" />
```

不写 `ui` 时默认就是 `en-US`。中文项目只需要：

```ts
const pling = createPling({ ui: { locale: "zh-CN" } });
```

## 3. 详细功能

### 3.1 默认英文，中文显式选择

框架内置两份目录：`en-US` 与 `zh-CN`。解析顺序是：

1. 显式 locale 精确匹配；
2. 同语言匹配（`zh` → `zh-CN`）；
3. 回退 `en-US`。

因此：

```ts
createPling().ui.locale;                         // "en-US"
createPling({ ui: { locale: "zh" } }).ui.locale; // "zh-CN"
createPling({ ui: { locale: "ja-JP" } }).ui.locale; // "en-US"（没有日文目录）
```

`"auto"` 是显式选项，不会默认开启：

```ts
createPling({ ui: { locale: "auto" } });
```

它按 `navigator.languages` 的顺序找第一个有目录的语言；都没有就回退英文。

### 3.2 运行时切换不重挂载

页面顶部的语言按钮调用：

```ts
const pi = usePling();
pling.ui.setLocale("zh-CN");
```

`ui.locale` 是响应式 getter，组件模板里通过 `ui.t(...)` 取文案，所以按钮、页签、空状态会立即更新。
业务组件不会被销毁重建。

本案例的测试明确验证了这一点：切换后 `.dock__launcher` 从 `Ask Pling` 变成 `问助手`，
而 `#todo-title` 仍然是 `Today`。

### 3.3 主题：light / dark / auto

```ts
pling.ui.setTheme("light");
pling.ui.setTheme("dark");
pling.ui.setTheme("auto");
```

- `light` / `dark` 使用内置 token。
- `auto` 监听 `prefers-color-scheme`，并用 `pling.ui.resolvedTheme` 告诉你实际生效的是哪一个。
- 主题只作用于 Pling 组件的 subtree，不改 `body` 或业务页面样式。

### 3.4 品牌 token

token 会展开成 `--pling-*` CSS 变量，例如：

| token | CSS 变量 |
| --- | --- |
| `colorPrimary` | `--pling-color-primary` |
| `colorPrimaryStrong` | `--pling-color-primary-strong` |
| `colorText` | `--pling-color-text` |
| `colorBorder` | `--pling-color-border` |
| `radiusLg` | `--pling-radius-lg` |
| `shadowPanel` | `--pling-shadow-panel` |
| `fontFamily` | `--pling-font-family` |

本案例的 Blue / Teal 按钮会同时改 `colorPrimary` 与 `colorPrimaryStrong`，聊天面板的按钮和焦点色立即变化。

> 注意：`setTheme()` 是**替换**。如果之前设置过品牌 token，`setTheme("dark")` 会回到内置 dark token。
> 案例里用 `setTheme({ mode, tokens })` 每次都把品牌 token 带上。

### 3.5 自定义 class

```ts
createPling({
  ui: { classNames: { launcher: "demo-brand-launcher" } },
});
```

`demo/styles.css` 给这个 class 加了一圈外发光：

```css
.demo-brand-launcher {
  outline: 2px solid rgb(46 157 247 / 28%);
  outline-offset: 3px;
}
```

可用槽位：`dock`、`panel`、`launcher`、`chat`。结构性样式才用它；颜色、圆角、阴影优先用 token。

### 3.6 业务文案不会被翻译

`Today`、`What needs to be done?`、`business component` 都写在业务组件里。切到中文后它们保持原样。

这是有意的：框架不知道业务文案的语义，也不应该接管应用自己的 i18n。业务文案继续用 Vue I18n、
项目自己的目录或后端下发。

### 3.7 自定义目录与新增语言

```ts
createPling({
  ui: {
    locale: "fr-FR",
    messages: {
      "fr-FR": { "dock.launcher.open": "Demander à Pling" },
    },
  },
});
```

没有覆盖的 key 会回退英文。message key 是稳定契约，可以安全地翻译和缓存。

## 4. API 参考

### `createPling({ ui })`

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `locale` | `string \| "auto"` | `"en-US"` | `"auto"` 才读取浏览器语言 |
| `theme` | `"light" \| "dark" \| "auto" \| { mode, tokens }` | `"light"` | token 为 `Partial<PlingThemeTokens>` |
| `messages` | `Record<string, Record<string, string>>` | `{}` | 覆盖或新增语言目录 |
| `classNames` | `{ dock?, panel?, launcher?, chat? }` | `{}` | 追加 class |

### `pling.ui`

| 成员 | 说明 |
| --- | --- |
| `locale` | 当前 locale |
| `theme` | 当前主题配置（字符串或对象） |
| `resolvedTheme` | `"light" \| "dark"` |
| `cssVars` | 当前 token 的 CSS 变量 |
| `classNames` | 应用传入的 class 槽位 |
| `t(key, params?)` | 翻译并插值 |
| `setLocale(locale)` | 运行时切换语言 |
| `setTheme(theme)` | 运行时切换主题 |
| `destroy()` | 注销系统主题监听 |

### 测试

```bash
pnpm --filter @plingjs/case-071-vue-english-ui test
```

覆盖 4 条：

1. 不配置 `ui` 时是英文；
2. 运行时切换中文，且业务文案不变；
3. `light / dark` 与自定义 token 落到 CSS 变量；
4. `classNames.launcher` 落在悬浮按钮上。

## 5. 手工验证清单

打开 `http://localhost:5173/demo/`（端口以 dev server 输出为准）：

1. 右下角按钮初始显示 **Ask Pling**。
2. 点 **中文** → 按钮变成 **问助手**，页签变成 **对话 / 最近操作**；左侧 `Today` 不变。
3. 点 **English** → 恢复英文。
4. 点 **Dark** → 聊天面板变深色；点 **Auto** → 跟随系统主题。
5. 点 **Teal** → 面板主色变化，页面业务按钮不变。
6. 悬浮按钮外圈应有一层淡蓝色 outline（来自 `demo-brand-launcher`）。

## 6. 已知限制

- 框架错误摘要与配置诊断已本地化，错误码原样保留；动作执行器 / 业务返回的原始 `message`
  仍作为二级技术细节保留原文，不强行翻译。
- 内置目录只有 `en-US` / `zh-CN`；Tier 2 语言先通过 `messages` 增加。
- React / Vanilla 已接入同一套 `@plingjs/ui`；跨三端契约由
  [`074`](../../074-cross-adapter-ui-theme/docs/TUTORIAL.md) 回归。
- `auto` 在 SSR / 没有 `matchMedia` 的环境里按浅色处理。
- 主题不提供 `z-index` token（由适配器的 `PLING_UI_Z_INDEX` 常量管理），避免业务坐标系冲突。
