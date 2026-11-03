# 界面语言与主题

Pling 自带一套很薄的 UI 文案与主题 token，供 Vue、React、Vanilla 的问答入口与 `<AgentChat>` 使用。
它只负责**框架自己的控件**：按钮、页签、空状态、确认框、ARIA label、运行时错误摘要与配置诊断。
业务页面的标题、提示、业务错误仍然由应用自己负责。

## 默认就是英文

不配置 `ui` 时，三个适配器都使用 `en-US`：

```ts
import { createPling } from "@plingjs/vue";

const pling = createPling();
// pling.ui.locale === "en-US"
// 悬浮按钮显示 "Ask Pling"
```

`createPling({ ui })` 在 `@plingjs/vue`、`@plingjs/react` 与 `@plingjs/vanilla` 中同名同义。
只有渲染入口不同：

```tsx
// React
const pling = createPling({ ui: { locale: "zh-CN" } });
<PlingProvider pling={pling}><AgentDock /></PlingProvider>
```

```ts
// Vanilla
const pling = createPling({ ui: { locale: "zh-CN" } });
pling.dock();
```

中文需要显式选择：

```ts
const pling = createPling({ ui: { locale: "zh-CN" } });
```

这样升级框架不会悄悄改变存量应用的语言。旧项目如果原本依赖中文默认值，在入口补一行
`ui: { locale: "zh-CN" }` 即可。

## 运行时切换

```ts
pling.ui.setLocale("zh-CN");
pling.ui.setLocale("en-US");
```

切换不需要刷新页面，也不需要重新挂载应用。Vue 通过响应式 getter、React 通过
`useSyncExternalStore`、Vanilla 通过订阅共享控制器，都会原地更新。

## 模型侧语言与界面语言是两件事

`ui.locale` 只影响**用户看到的 Pling 控件**，不会切换发给模型的脚手架。
框架生成的系统提示、页面上下文标题、动作标签与工具 schema 始终使用英文；
这与界面当前是 `en-US` 还是 `zh-CN` 无关。

模型侧固定英文，是为了让同一套提示词、评测和缓存跨国复用，而不是替业务做 i18n。
三层边界如下：

- **框架脚手架**：英文。包括规则、`Page structure` / `Records on this page` 等段标题、`flow:N steps` / `derived` 等标签，以及发给模型的错误消息和工具回执。
- **业务声明与页面数据**：保持开发者写的原文。动作 `desc`、区域 `label` / `description`、行字段、页面标题和反馈文案都不翻译。
- **最终回答**：跟随用户最新一条消息的语言。英文提问用英文答，中文提问用中文答；不会因为脚手架是英文而改成英文。

```ts
const pling = createPling({
  ui: { locale: "zh-CN" }, // 只影响悬浮入口、面板与“最近操作”文案
  agent: {
    config: {
      // 这段是业务角色说明，可以继续用中文；它会追加在英文框架规则之后
      systemPrompt: "你是这个订单后台里的助手。",
    },
  },
});
```

不需要为不同语言复制多套 demo。一个 demo 保持同一份页面与动作声明，用 `setLocale()` 切换界面即可；
模型侧行为不会分叉，维护成本也不会翻倍。

「最近操作」里由框架生成的摘要也跟随 `ui.locale`，包括变更证据、复合动作步骤、拦截原因和
保真度标签。例如英文模式显示 `Changed: updated 1 record (...)`，不会混入中文；开发者写的
`desc` 和业务参数仍保持原文，它们属于业务文案。

运行时错误遵循同一条规则：**错误码不翻译，展示摘要按 locale 渲染，模型侧消息固定英文**。
英文界面里的 `ACTION_NOT_FOUND`、`PERMISSION_DENIED`、`LLM_FAILED` 会配上英文摘要；切到中文后
同一批事件原地变成中文摘要，`code` 保持不变。发给模型的技术 `message` 与工具回执不会随
`ui.locale` 改变，避免切换界面语言后模型行为分叉；业务自己抛出的错误原文保持不动。配置缺失等
诊断使用结构化 `code + params`，因此英文模式不会显示硬编码中文提示。

`"auto"` 是**显式选择**，不会默认开启：

```ts
const pling = createPling({ ui: { locale: "auto" } });
```

它按 `navigator.languages` 的顺序匹配内置目录；没有匹配时回退到 `en-US`。传入不支持的语言
（例如 `ja-JP` 且没有自定义目录）同样回退到 `en-US`，不会静默猜成中文。

## 自定义文案

企业可以只覆盖其中几条，不必复制整份目录：

```ts
const pling = createPling({
  ui: {
    locale: "en-US",
    messages: {
      "en-US": {
        "dock.launcher.open": "Ask the page",
        "chat.send": "Go",
      },
    },
  },
});
```

也可以新增语言：

```ts
const pling = createPling({
  ui: {
    locale: "fr-FR",
    messages: {
      "fr-FR": { "dock.launcher.open": "Demander à Pling" },
    },
  },
});
```

没有翻译的 key 会回退到英文，最后才显示 key 本身。message key 是稳定契约，可以安全地做
翻译、缓存和测试；不要覆盖成与业务状态耦合的句子。

## 主题：light / dark / auto

```ts
const pling = createPling({ ui: { theme: "light" } });

pling.ui.setTheme("dark");
pling.ui.setTheme("auto"); // 跟随 prefers-color-scheme
```

`auto` 会监听系统主题变化；`ui.resolvedTheme` 给出当前实际生效的 `"light" | "dark"`。

主题只作用于 Pling 的组件 subtree，不修改 `body`、全局背景或业务页面的 CSS。

## 品牌 token

颜色、圆角、阴影、字体都以 CSS 变量输出：

```ts
const pling = createPling({
  ui: {
    theme: {
      mode: "light",
      tokens: {
        colorPrimary: "#2e9df7",
        colorPrimaryStrong: "#1677c8",
        radiusLg: "16px",
      },
    },
  },
});
```

变量名是 token 名的 kebab-case 加 `--pling-` 前缀，例如 `colorPrimary` →
`--pling-color-primary`。`ui.cssVars` 可以读到当前完整的一份。

> `setTheme()` 是替换而不是合并。先设置过自定义 token，再调用 `setTheme("dark")` 会回到
> 内置 dark token。需要保留品牌色时，把 token 一起传进去：
> `setTheme({ mode: "dark", tokens: brandTokens })`。

## 自定义 class

`classNames` 是给应用 CSS 的挂钩，不是第二套主题系统：

```ts
const pling = createPling({
  ui: { classNames: { launcher: "brand-launcher", panel: "brand-panel" } },
});
```

```css
.brand-launcher {
  outline: 2px solid rgb(46 157 247 / 28%);
  outline-offset: 3px;
}
```

可用槽位：`dock`、`panel`、`launcher`、`chat`。复杂品牌化优先改 token；只有 token
表达不了的结构性样式再用 class。

## 业务文案不会被翻译

```vue
<h1>Today</h1>
```

切换到 `zh-CN` 后，Pling 的按钮会变成中文，但 `Today` 仍然是 `Today`。这是刻意的：
框架不知道业务文案的语义，也不应该接管应用自己的 i18n。业务文案继续用 Vue I18n、
项目自己的目录或后端下发。

## 验证

完整可运行案例：

- `cases/071-vue-english-ui`：Vue 的完整视觉演示；
- `cases/074-cross-adapter-ui-theme`：Vue / React / Vanilla 的同一份契约回归。

```bash
pnpm --filter @plingjs/case-071-vue-english-ui dev
pnpm --filter @plingjs/case-071-vue-english-ui test
pnpm --filter @plingjs/case-074-cross-adapter-ui-theme test
```

页面右侧控制条可以实时切换 English / 中文、Light / Dark / Auto，以及蓝色 / 青色品牌 token。
071 验证 Vue 视觉与交互；074 验证三端默认英文、运行时切换、同一套 token、四个 class 槽位与
自定义目录回退完全一致。

## 什么时候不该用

- 想翻译业务页面正文：用应用自己的 i18n，不要往 `messages` 里塞业务文案。
- 想彻底换一套聊天 UI：用 `<AgentChat>` 纯展示组件自己渲染，或直接消费 `SessionEvent`。
- 想按用户权限改变控件行为：那是动作声明与权限层的事，不属于 UI 主题。
