# 安装

## 前提

| 项 | 要求 |
| --- | --- |
| 框架 | Vue 3.4+（需要 `v-bind` 对象语法与组合式 API）；或 React 16.3+（16.3–16.7 使用 `@plingjs/react/legacy`）；原生 JS 无框架要求 |
| 构建工具 | Vite 5+（其它能处理 `.vue` 与 TS 的也行，但只有 Vite 那条路验证过） |
| Node | 20+（只影响本仓库开发；你的业务工程不受限） |

## 装包

```bash
pnpm add @plingjs/vue @plingjs/agent @plingjs/core

# 上线要走自己的薄 Node 层时（服务端密钥 / 鉴权 / 审计）：
pnpm add @plingjs/server

# 需要跨设备任务连续性（可选）：
pnpm add @plingjs/continuity-http @plingjs/agent
```

React 项目用适配器包：

```bash
pnpm add @plingjs/react @plingjs/core react
```

原生 JS / 存量页面用：

```bash
pnpm add @plingjs/vanilla @plingjs/core
```

`@plingjs/vue` 会带出 `@plingjs/agent` 与 `@plingjs/core`；显式写全是为了让 lockfile 里的版本一眼可见。
如果你想直接用 agent 层的 API（`createAgentRuntime` / `resolveAgentConfig` / `createOpenAiLlm`），
或者只想用骨架、不装 Vue 适配器，也可以只装对应的包：

```bash
pnpm add @plingjs/agent   # 不要 Vue，只要会话循环
pnpm add @plingjs/core    # 只要注册表与执行流水线
```

各包管什么：

| 包 | 管什么 | 什么时候直接引它 |
| --- | --- | --- |
| `@plingjs/vue` | `v-tool` / `v-record` / `v-scope`、`useAgentState` / `useAgentStoreState`、`<AgentDock>` 等 | 永远（Vue 项目） |
| `@plingjs/react` | `<PlingProvider>` / `usePlingTool` / `useAgentTool` / `usePlingRecord` / `usePlingScope` / `usePlingState` / `<AgentDock>` / L1 派生 | React 项目 |
| `@plingjs/vanilla` | `createPling` / `tool` / `action` / `record` / `scope` / `state` / `dock` / `derive` | 原生 JS 或非 Vue / React 页面 |
| `@plingjs/dom` | 框架无关的 UI 原语、目标解析、可用性判定与滚动 | 写新适配器 / 直接调 DOM 原语时 |
| `@plingjs/agent` | 会话循环、上下文组装、模型协议、确认、观测 | 要自己接运行时 / 换模型实现时 |
| `@plingjs/continuity-http` | 浏览器 HTTP authority、Web `Request → Response` handler、测试内存后端 | 需要 `scope: "remote"` 跨设备续接时 |
| `@plingjs/core` | 注册表、UI 原语、权限、执行流水线 | 写非 Vue 适配器 / 做测试替身时 |
| `@plingjs/server` | OpenAI 兼容代理、服务端密钥、鉴权、审计、限额 | 部署到生产 / 不想让密钥进浏览器时 |

::: info 当前版本
`@plingjs/*` 目前是 `0.1.0-alpha.x`。npm 上是标准构建产物（ESM + `.d.ts`），没有源码目录；
仓库内开发仍通过 `workspace:*` 直接引 `packages/*/src`，两边用法一致。
版本语义、发布顺序与回滚方式见[发布与版本策略](/guide/release)。
:::

## 接线

### 应用入口

```ts
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import "@plingjs/vue/style.css";
import App from "./App.vue";

const pling = createPling();                            // ① 建实例
createApp(App).use(pling.plugin).mount("#app");      // ② 装到应用上
```

`createPling()` 返回的是个 `PlingElement`：

| 成员 | 用途 |
| --- | --- |
| `plugin` | 喂给 `app.use()`，注册 `v-tool` / `v-record` / `v-scope` |
| `registry` | 注册表。`registry.snapshot()` = 模型此刻看到的世界 |
| `scopes` | 作用域控制器（可见性裁剪的引擎） |
| `setActiveScopes(ids)` | 手动声明「当前活跃区域」（自动通道之外的兜底） |
| `agent` | 应用级给问答入口的接线（`createPling({ agent: { config, llm, policy } })`） |

### 页面里放入口

```vue
<script setup lang="ts">
import { AgentDock } from "@plingjs/vue";
</script>

<template>
  <YourApp />
  <AgentDock title="页面助手" />
</template>
```

就这两处。业务组件里剩下的都是**声明**（`v-tool` 等），不是接线。

## 样式

安装包之后引一次样式：

```ts
import "@plingjs/vue/style.css";
```

构建产物里 `.vue` 的 scoped 样式会被抽取到这一个 CSS 文件；不引它，浮窗能工作但没样式。
样式全部带组件作用域，不会污染你的全局样式；浮窗整体 `position: fixed`，不参与文档流。

## TypeScript

`v-tool` 的值有类型，写错了 TS 会报：

```ts
import type { ToolOptions } from "@plingjs/vue";

const toggleAll: ToolOptions = { id: "toggle_all", desc: "把所有待办标记为已完成" };
```

模板里直接用对象字面量也可以，类型由全局指令声明提供（`packages/vue/src/vite-env.d.ts` 里注册的）。

## 怎么确认装好了

```ts
const pling = createPling();
console.log(pling.registry.snapshot().actions.length);   // 页面里声明了几个动作
```

在 dev 里刷新页面，如果 `actions` 一直是 `0`，八成是少了 `app.use(pling.plugin)`（页面不会报错，但 agent 看不见任何动作）。

如果已经声明了动作、但页面还有没声明的按钮或输入框，Vite dev 会自动打印一行覆盖率提示；
它不会替你补动作，只告诉你哪些控件还不在 Agent 的能力清单里。明细用 `pling.inspectCoverage()` 查看。

## 下一步

- [关键概念](/guide/concepts)
- [快速上手](/guide/quick-start) 里的第 3 步：写第一个 `v-tool`
