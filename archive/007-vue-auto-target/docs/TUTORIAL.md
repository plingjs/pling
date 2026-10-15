# 007 · 动作目标自动定位教程

> 本教程针对 `cases/007-vue-auto-target`。它修的是 006 之后暴露出来的一个**覆盖面**问题：
> 「低保真度」不是个别现象，而是 UI 组件库场景下的**常态**。

## 介绍

### 问题：`v-tool` 落在组件的根元素上

`v-tool` 写在自定义组件上时，指令落在组件的**根元素**上。如果根元素是包装 `<div>`、真正的 `@click` 在内层 `<button>`，那么 DOM 模拟（`el.click()`）会冒泡上去没人接——**动作执行"成功"，但没有任何效果**。

006 里我们为这种情况加了注册期告警，但只做到「出声」。而你一旦用上组件库（Element Plus / Ant Design / 自研 UI 库），**大部分控件都是这个形状**：`<el-select>`、`<el-date-picker>`、`<MyCard>`…… 于是 `low` 遍地都是，开发者要在每一处补 `run`。

### 解法：注册期算出「这个原语该作用在谁身上」

007 让框架自己把目标**下沉到内层原生元素**：

```html
<!-- 007 之前：low，点了没反应，必须写 run -->
<SortToggle :ascending="ascending" @toggle="toggleSort"
  v-tool="{ id: 'toggle_sort', desc: '切换按金额排序' }" />

<!-- 007 之后：auto，框架自己定位到内层的 <button> -->
<SortToggle :ascending="ascending" @toggle="toggleSort"
  v-tool="{ id: 'toggle_sort', desc: '切换按金额排序' }" />
```

实测（同一份代码、组件一行没改）：006 里 `toggle_sort` 点了没反应；007 里它**真的把表格按金额升序排了**。

### 保真度阶梯：本质是「谁为这个绑定背书」

这一版把 `Fidelity` 从两档扩成三档，因为「框架猜的」和「开发者保证的」不是一回事：

| 值 | 谁背书 | 怎么来的 | 徽章 |
| --- | --- | --- | --- |
| `high` | 开发者 / 天然 | 给了 `run`（注入），或声明元素本身就是原生可交互元素 | 蓝 |
| `auto` | 框架 | 内层恰好有一个能执行该原语的原生元素，框架定位到了它 | 紫 |
| `low` | 没人 | 找不到目标或候选不唯一，只能对声明元素做 DOM 模拟 | 橙 |

## 快速上手

```bash
pnpm --filter @pageelf/case-007-vue-auto-target dev      # 打开 /demo/
pnpm --filter @pageelf/case-007-vue-auto-target test     # 39 个用例
pnpm --filter @pageelf/case-007-vue-auto-target build
```

demo 里三个对照控件，打开右栏面板一眼能看到差异：

| 动作 | 情况 | 徽章 |
| --- | --- | --- |
| `toggle_sort` | 包装 div 里唯一一个 button | `auto`（006 里是 `low`） |
| `export_report` | 包装 span 里**两个** button，说不清点哪个 | `low` + 注册期告警 |
| `export_report_targeted` | 同一个组件，写了 `target: 'button.primary'` | `high` |

## 详细功能

### 1. 判定顺序

注册期按固定顺序解析，**先到先得**：

```
1. 给了 run                 → high（注入，不需要找目标）
2. 显式写了 fidelity         → 尊重开发者的选择（不再自动找）
3. 显式写了 target 选择器    → 按选择器在内层找；找到 = high，找不到 = low + 告警
4. 声明元素本身是原生可交互  → high
5. 内层恰好一个匹配的原生元素 → auto  ← 这一版新增
6. 0 个候选                 → low + 告警
7. 多个候选                 → low + 告警（提示有几个候选、怎么消歧）
```

第 2 条很重要：**显式声明永远优先于自动推断**。开发者说了 `fidelity: 'low'` 就是他有自己的理由，框架不吵也不猜。

### 2. 候选按原语区分

「点按钮」和「填输入框」要找的不是同一种元素，所以候选选择器按原语分：

| 原语 | 候选 |
| --- | --- |
| `click` | `button` / `a[href]` / `summary` / `input[type=checkbox]` / `input[type=radio]` / `[role=button]` / `[tabindex]` |
| `type` | `input`（排除 checkbox/radio/submit/button）/ `textarea` / `[contenteditable]` |
| `select` | `select` |
| `press` | `input` / `textarea` / `[contenteditable]` |
| `navigate` | `a[href]` |

所以「包装 div 里有 1 个按钮 + 1 个输入框」时：

- 声明 `action: 'fill'` → 候选只有输入框 → `auto`，能填进去；
- 声明默认的 `click` → 候选只有按钮 → `auto`，点得中；
- 如果只有一个 `v-tool` 而它两种都想要，那是**两个动作**，应该声明两次（对应 004 的「参数消失」）。

### 3. 候选不唯一时不瞎猜

```html
<ExportMenu v-tool="{ id: 'export_report', desc: '导出报表' }" />
<!-- 内层：<button class="primary">导出报表</button> + <button class="icon">⚙︎</button> -->
```

框架**不会**替你挑第一个。它会：

```
[pageelf] 动作 "export_report"（<span>）内层找到 2 个候选元素，无法确定动作目标。
  请显式指定其中之一，否则动作会作用在 <span> 上、多半不生效。
  修法二（指定目标）：v-tool="{ id: 'export_report', desc: '…', target: 'CSS 选择器' }"
  修法一（就近注入）：v-tool="{ id: 'export_report', desc: '…', run: 你的处理函数 }"
```

消歧只要一行：

```html
v-tool="{ id: 'export_report_targeted', target: 'button.primary', desc: '导出报表' }"
```

### 4. 目标失效会自动重算

组件重渲染可能把内层节点换掉。执行时如果缓存的目标已经不在 DOM 里，框架会按同一套规则**重新解析一次**；实在找不到就回落到声明元素（并按原保真度如实回报）。

## API 参考

### `Fidelity`（core）

```ts
type Fidelity = "high" | "auto" | "low";
```

### `v-tool` 的 `ToolOptions`（007 新增加粗）

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `desc` | `string` | 必填 | 给 agent 的说明 |
| `id` | `string` | 自动生成 | 稳定 id |
| `kind` | `"read" \| "write" \| "danger"` | `write` | 风险等级 |
| `action` | `"click" \| "fill" \| "select" \| "press"` | 自动推断 | 覆盖动作类型 |
| `key` | `string` | `Enter` | `press` 按哪个键 |
| `scope` | `string` | 继承 `v-scope` | 作用域 |
| `fidelity` | `Fidelity` | 自动推断 | 显式声明后**不再自动定位** |
| **`target`** | `string` | — | 在声明元素内部查找目标的 CSS 选择器（候选不唯一时用它消歧） |
| **`autoTarget`** | `boolean` | `true` | 关掉自动定位 |
| `run` | `(value?) => void` | — | 注入行为（最高优先级） |

### `PageelfOptions`

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `onWarn` | `console.warn` | 注册期告警出口；生产可传 `() => {}` 静音 |

告警只覆盖三种「需要人工介入」的情况：`unresolved`（找不到候选）、`ambiguous`（候选不唯一）、`target-missing`（显式选择器没匹配到）。自动定位成功**不告警**。

### 执行结果

| 保真度 | `execute()` 返回 |
| --- | --- |
| `high` | `{ result: { ok: true } }` |
| `auto` | `{ result: { ok: true, fidelity: "auto" } }` |
| `low` | `{ result: { ok: true, fidelity: "low", warning: "仅 DOM 模拟，效果未验证" } }` |

### `src/tool/target.ts`

| 导出 | 说明 |
| --- | --- |
| `resolveTarget(el, primitive, options)` | 返回 `{ element, fidelity, reason, candidates }` |
| `isNativeInteractive(el)` | 元素本身是不是原生可交互元素 |
| `targetWarning(actionId, tag, primitive, resolution)` | 生成告警文案，不需要人工介入时返回 `null` |

`reason` 取值：`injected` / `declared` / `native` / `auto` / `unresolved` / `ambiguous` / `target-missing`。

## 设计取舍

- **默认开启自动定位。** 组件库场景下 `low` 是常态，默认关掉等于把负担推回给开发者。但「框架猜的」必须和「开发者保证的」区分开——所以有 `auto` 这一档，而不是含糊地升级成 `high`。
- **宁可不做，也不瞎做。** 候选不唯一时坚持 `low` + 告警，不挑第一个。点错按钮在真实业务里可能比点不动更糟。
- **显式声明永远优先。** `fidelity` / `target` / `run` 任一存在，自动推断就退场。
- **自动定位只解决「点哪儿」，不解决「点几次」。** 自定义下拉要先展开再选，那是两步操作（`click` + `click`），或者交给 `run`；框架不该假装一步能搞定。

## 已知限制

- **只做「元素级」定位**，不理解组件语义。`<el-select>` 那种「先展开再选」的交互仍然要 `run`，或者由模型组合两步。
- **候选唯一 ≠ 语义正确**。唯一候选是启发式，不排除选错（比如卡片里唯一的按钮其实是「关闭」）。
- **`low` 仍然只是「出声」，不是「可判定」**。真正把「执行成功但没效果」变成可判定失败，需要 `verify` 后置条件——见 `docs/INDEX.md` 未决问题。
- **自动定位发生在注册期**，如果内层元素是后来异步渲染出来的，注册时可能算不出来；此时用 `target` 显式指定，或在元素渲染后再声明。

## 从 006 继承的能力

以下能力原样保留，细节见 `cases/006-vue-auto-scope/docs/TUTORIAL.md`：

- `v-scope` 容器级作用域 + 子元素继承
- 双 `IntersectionObserver` 可见性自动裁剪
- 快照元信息 `scopes: { total, visible, hasMore, explore }`
- 自动生成的探索动作 `pageelf_reveal_<id>` / `pageelf_scroll_<id>`
- 面板固定视口高度（避免「滚动 → 面板变矮 → scrollTop 被夹回」的自咬回路）
