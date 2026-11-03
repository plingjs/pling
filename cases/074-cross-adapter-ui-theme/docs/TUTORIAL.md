# 跨适配器 UI 契约

> 对应能力：`@plingjs/ui` + Vue / React / Vanilla 的 `createPling({ ui })`。
> 目标：用一份配置，让三种前端技术栈的 Pling 界面拥有一致的语言、主题和品牌挂钩。

## 1. 介绍

Pling 的框架界面（悬浮入口、对话、最近操作、确认条、任务页）有自己的按钮和状态文案。
这些文案不属于业务，也不应该由每个适配器各写一套。

`@plingjs/ui` 是唯一真相：它提供英文 / 中文目录、语言解析、主题 token 和订阅；
三个适配器只负责把同一份快照渲染到自己的技术栈里。

这个案例用三个真实入口验证同一份契约：

| 表面 | 入口 |
| --- | --- |
| Vue | `<AgentDock>` |
| React | `<AgentDock>` |
| 原生 JS | `pling.dock()` |

不需要模型或网络。测试只检查框架 UI 的行为。

## 2. 快速上手

### 2.1 三端配置

```ts
// Vue / React / Vanilla 的 createPling 都接受同一个 ui 字段
const pling = createPling({
  ui: {
    locale: "en-US",
    theme: {
      mode: "dark",
      tokens: { colorPrimary: "#2e9df7", radiusLg: "16px" },
    },
    classNames: {
      dock: "brand-dock",
      panel: "brand-panel",
      launcher: "brand-launcher",
      chat: "brand-chat",
    },
  },
});
```

业务仍然只接入自己的入口：

```vue
<!-- Vue -->
<AgentDock />
```

```tsx
// React
<AgentDock />
```

```ts
// Vanilla
pling.dock();
```

### 2.2 运行时切换

```ts
pling.ui.setLocale("zh-CN");
pling.ui.setTheme({ mode: "light", tokens: { colorPrimary: "#0f766e" } });
```

不需要重建页面或问答入口。Vue 通过响应式 getter、React 通过
`useSyncExternalStore`、Vanilla 通过订阅控制器，都会原地重绘。

### 2.3 运行案例

```bash
pnpm --filter @plingjs/case-074-cross-adapter-ui-theme test
pnpm --filter @plingjs/case-074-cross-adapter-ui-theme typecheck
```

## 3. 详细功能

### 3.1 English-first

不传 `ui.locale` 时，三端都解析为 `en-US`。这是开源产品的默认值，不依赖浏览器语言。

需要跟随浏览器时显式写：

```ts
createPling({ ui: { locale: "auto" } });
```

`auto` 按 `navigator.languages` 的顺序寻找第一个可用目录，找不到就回退英文。

### 3.2 同一份 message key

框架文案使用稳定 key，例如：

```ts
pling.ui.t("dock.launcher.open");
pling.ui.t("dock.tab.activity");
pling.ui.t("dock.model.unconfigured");
```

内置目录只有 `en-US` / `zh-CN`。新增语言通过 `messages` 覆盖：

```ts
createPling({
  ui: {
    locale: "fr-FR",
    messages: {
      "fr-FR": {
        "dock.launcher.open": "Demander à Pling",
        "dock.tab.activity": "Activité",
      },
    },
  },
});
```

没有覆盖的 key 回退英文。业务文案（例如 Todo 标题）不会被框架翻译。

### 3.3 主题只作用于 Pling subtree

每个 token 映射为 CSS 变量：

```text
colorPrimary -> --pling-color-primary
colorBg      -> --pling-color-bg
radiusLg     -> --pling-radius-lg
```

适配器把变量挂在自己的界面根节点上，不修改 `body`，因此不会污染业务页面。

`setTheme("dark")` 表示“使用内置深色 token”，会替换之前的品牌 token。若希望深色仍有品牌色：

```ts
pling.ui.setTheme({ mode: "dark", tokens: { colorPrimary: "#2e9df7" } });
```

### 3.4 class hook 不是第二套主题系统

`classNames` 只让应用附加自己的 class，适合结构性定制：

| 槽位 | 位置 |
| --- | --- |
| `dock` | 整个悬浮外壳 / 根节点 |
| `panel` | 对话面板 |
| `launcher` | 收起 / 打开按钮 |
| `chat` | 对话主体 |

颜色、圆角、阴影优先用 token。class 不应该被当成一套独立的主题 API。

### 3.5 三端相等的边界

| 能力 | Vue | React | Vanilla |
| --- | --- | --- | --- |
| 默认英文 | 是 | 是 | 是 |
| 运行时换语言 | 是 | 是 | 是 |
| `light / dark / auto` | 是 | 是 | 是 |
| 品牌 token | 是 | 是 | 是 |
| 四个 class 槽位 | 是 | 是 | 是 |
| 自定义 message 目录 | 是 | 是 | 是 |

不相等的是组件结构和业务集成方式：Vue 用插件与组件，React 用 Provider 与组件，Vanilla
用命令式元素声明。UI 契约相同，不意味着三种框架的生命周期被合并。

## 4. API 参考

### `createPling({ ui })`

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `locale` | `string \| "auto"` | `"en-US"` | 显式语言；只有 `"auto"` 读取浏览器 |
| `theme` | `PlingTheme` | `"light"` | `light` / `dark` / `auto` 或 `{ mode, tokens }` |
| `messages` | `Record<string, Record<string, string>>` | `{}` | 新增 / 覆盖目录 |
| `classNames` | `PlingClassNames` | `{}` | `dock` / `panel` / `launcher` / `chat` |

### `pling.ui`

| 成员 | 说明 |
| --- | --- |
| `locale` | 当前解析后的语言 |
| `theme` | 当前主题配置 |
| `resolvedTheme` | 实际生效的 `light` / `dark` |
| `cssVars` | 当前 token 的 CSS 变量 |
| `classNames` | 应用传入的 class 槽位 |
| `t(key, params?)` | 翻译并插值 |
| `setLocale(locale)` | 运行时切换语言 |
| `setTheme(theme)` | 运行时切换主题 |
| `destroy()` | 注销系统主题监听 |

## 5. 如何验证

```bash
pnpm --filter @plingjs/case-074-cross-adapter-ui-theme test
```

四条测试分别验证：

1. 三端默认英文，`setLocale("zh-CN")` 后入口、页签和控制器文案一起切换；
2. 同一份品牌 token 与 classNames 落到三端根节点、面板、按钮和对话主体；
3. `fr-FR` 自定义目录生效，缺省 key 统一回退英文。
4. 未配置模型时三端都显示同一份英文诊断，切到中文后原地重译；`NOT_CONFIGURED` 错误码保持不变。

如果需要人工观察 Vue 侧的完整视觉效果，运行
[`071`](../../071-vue-english-ui/docs/TUTORIAL.md) 的演示。

## 6. 已知限制

- `auto` 在 SSR 或没有 `matchMedia` 的环境里按浅色处理。
- 内置目录目前只有 `en-US` / `zh-CN`；其他语言先通过 `messages` 增量提供。
- 同一混合框架页面里，三个适配器各自持有自己的 UI controller；如果需要“一处切换、全页同步”，
  由应用把它们接到同一个设置项上，或等待页面级共享 UI 控制器的后续切片。
- 主题变量不包含 `z-index`；它由适配器的 `PLING_UI_Z_INDEX` 统一管理。
