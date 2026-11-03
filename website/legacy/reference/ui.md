# `@plingjs/ui`

`@plingjs/ui` 是 Vue、React、Vanilla 适配器共用的**纯数据层**：文案目录、locale 解析、
主题 token、CSS 变量与订阅控制器。它不包含 UI 框架或 DOM 概念。

## `createPling({ ui })`

应用通常不直接调用 `@plingjs/ui`，而是在任一所适配器的入口配置：

```ts
const pling = createPling({
  ui: {
    locale: "en-US",
    theme: "light",
    messages: { "en-US": { "chat.send": "Go" } },
    classNames: { launcher: "brand-launcher" },
  },
});
```

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `locale` | `string \| "auto"` | `"en-US"` | BCP 47。`"auto"` 才读取浏览器语言；不支持的语言回退英文 |
| `theme` | `"light" \| "dark" \| "auto" \| PlingThemeOverrides` | `"light"` | `auto` 跟随 `prefers-color-scheme` |
| `messages` | `Record<locale, Record<key, string>>` | `{}` | 覆盖或新增文案；缺 key 回退英文 |
| `classNames` | `{ dock?, panel?, launcher?, chat? }` | `{}` | 追加到对应根节点的 class |

### 主题对象

```ts
interface PlingThemeOverrides {
  mode?: "light" | "dark" | "auto";
  tokens?: Partial<PlingThemeTokens>;
}
```

`setTheme()` 是**替换**语义：传入字符串或只带 `mode` 的对象会丢掉之前的自定义 token。
需要保留品牌色时每次一起传：

```ts
pling.ui.setTheme({ mode: "dark", tokens: { colorPrimary: "#2e9df7" } });
```

## `pling.ui` 控制器

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `locale` | `string` | 当前 locale（只读 getter） |
| `theme` | `PlingTheme` | 当前配置（可能是字符串或对象） |
| `resolvedTheme` | `"light" \| "dark"` | `auto` 解析后的实际模式 |
| `cssVars` | `Record<string, string>` | 当前 token 的 CSS 变量 |
| `classNames` | `PlingClassNames` | 应用传入的 class 槽位 |
| `t(key, params?)` | `string` | 翻译并插值 `{name}` 参数 |
| `setLocale(locale)` | `void` | 运行时切换语言 |
| `setTheme(theme)` | `void` | 运行时切换主题 |
| `destroy()` | `void` | 注销系统主题监听（`createPling().destroy()` 会调用） |

### 直接使用控制器

自定义 UI 或未来的适配器可以复用同一个订阅实现：

```ts
import { createUiController } from "@plingjs/ui";

const ui = createUiController({ locale: "en-US", theme: "light" });
const stop = ui.subscribe(() => paint(ui.getSnapshot()));

ui.setLocale("zh-CN");
ui.setTheme({ mode: "dark", tokens: { colorPrimary: "#2e9df7" } });

stop();
ui.destroy();
```

`getSnapshot()` 是稳定快照：只有 locale、主题语义或 CSS 变量真的变化时才通知订阅者。

## Theme tokens

| token | CSS 变量 | 用途 |
| --- | --- | --- |
| `colorBg` | `--pling-color-bg` | 面板背景 |
| `colorSurface` | `--pling-color-surface` | 卡片 / 输入区背景 |
| `colorSurfaceMuted` | `--pling-color-surface-muted` | 次级背景 |
| `colorText` | `--pling-color-text` | 主文字 |
| `colorTextMuted` | `--pling-color-text-muted` | 次级文字 |
| `colorTextSubtle` | `--pling-color-text-subtle` | 占位 / 辅助文字 |
| `colorBorder` | `--pling-color-border` | 主边框 |
| `colorBorderMuted` | `--pling-color-border-muted` | 分隔线 |
| `colorPrimary` | `--pling-color-primary` | 主色 |
| `colorPrimaryStrong` | `--pling-color-primary-strong` | 主色加深 |
| `colorPrimarySoft` | `--pling-color-primary-soft` | 主色浅底 |
| `colorOnPrimary` | `--pling-color-on-primary` | 主色上的文字 |
| `colorDanger` | `--pling-color-danger` | 危险动作 |
| `colorDangerSoft` | `--pling-color-danger-soft` | 危险浅底 |
| `colorWarning` | `--pling-color-warning` | 警告 |
| `colorWarningSoft` | `--pling-color-warning-soft` | 警告浅底 |
| `colorSuccess` | `--pling-color-success` | 成功 |
| `colorSuccessSoft` | `--pling-color-success-soft` | 成功浅底 |
| `radiusSm` / `radiusMd` / `radiusLg` | `--pling-radius-sm` 等 | 圆角 |
| `shadowPanel` / `shadowLauncher` | `--pling-shadow-panel` 等 | 阴影 |
| `fontFamily` / `fontFamilyMono` | `--pling-font-family` 等 | 字体 |

## 直接调用（非 Vue 场景）

```ts
import { resolveLocale, resolveTheme, translate, availableLocales } from "@plingjs/ui";

resolveLocale(undefined);                     // "en-US"
resolveLocale("auto", { languages: ["zh-CN"] }); // "zh-CN"
resolveTheme("auto", { prefersDark: true }).mode; // "dark"
translate("zh-CN", "chat.handoff.step", { current: 2, total: 3 });
availableLocales();                           // ["en-US", "zh-CN"]
```

这些函数无副作用，可在 Node、SSR、测试或自定义适配器中复用。

## 错误码与诊断

错误码是协议，永远不翻译；界面文案按当前 locale 渲染。内置映射覆盖
`@plingjs/core` 的全部 `ActionErrorCode`，以及 agent 入口产生的 `NOT_CONFIGURED` / `LLM_FAILED` /
`SEND_FAILED`：

```ts
import { describePlingError, translate } from "@plingjs/ui";

const t = (key: string, params?: Record<string, string | number>) => translate("en-US", key, params);
describePlingError({ code: "ACTION_NOT_FOUND", message: "Unknown action" }, t);
// ACTION_NOT_FOUND: Action not found — Unknown action
```

规则：

- `code` 原样保留，包括未知 code（未知码显示 `Unknown error`，不会丢码）；
- 已知 code 映射到 `error.*` message key；开发者可以在 `messages` 中覆盖；
- 动作执行器返回的 `message` 是二级技术细节，不作为英文标签使用；
- 发给模型的错误 `message` 固定英文；上面的本地化只发生在用户界面与「最近操作」，不会改写工具回执；
- 配置诊断优先使用结构化 `code + params`，不会把中文 `hint` 混进英文界面。

```ts
import { describePlingDiagnostic } from "@plingjs/ui";

describePlingDiagnostic(
  { ready: false, code: "MODEL_BASE_URL_MISSING", params: { env: "VITE_AGENT_BASE_URL" } },
  t,
);
// Model base URL is not configured. Set VITE_AGENT_BASE_URL in .env.local, ...
```

底层映射表也可直接读取：`ACTION_ERROR_MESSAGE_KEYS`、`RUNTIME_ERROR_MESSAGE_KEYS`、
`ERROR_MESSAGE_KEYS`、`DIAGNOSTIC_MESSAGE_KEYS`。

## 相关

- 使用说明：[界面语言与主题](/guide/theme-i18n)
- Vue 手工案例：`cases/071-vue-english-ui`
- 三端契约案例：`cases/074-cross-adapter-ui-theme`
- 文案 key 定义：`packages/ui/src/messages.ts`
