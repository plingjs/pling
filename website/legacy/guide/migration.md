# 存量 Vue 项目接入

这一页只回答一个问题：**已经上线的 Vue 项目，怎样用最少的改动接入 Pling？**

结论先说：不需要重写业务函数，不需要先引入 Pinia / Vuex，也不需要理解 Surface、模型协议或执行器内部。先挑一条业务闭环，做三处接线，再给真正要开放给 Agent 的控件加声明。

完整可运行示例见仓库 `cases/048-vue-migration-checklist`。

## 1. 先划一条小闭环

不要从“把整站变成 Agent 可用”开始。先选一个每天都会用、结果容易判断的页面，例如：

> 打开工单列表 → 筛选待处理 → 搜索客户 → 关闭一张工单。

这条闭环只需要搜索框、筛选按钮和“关闭工单”按钮。报表导出、权限设置等低频或高风险入口先保持原样。

第一轮的目标不是覆盖全页面，而是确认：

1. 业务按钮可以保留原来的 `@click`；
2. Agent 执行动作时走的是同一条业务路径；
3. 没有声明的控件仍然对 Agent 不可见。

## 2. 安装

```bash
pnpm add @plingjs/vue @plingjs/agent @plingjs/core
```

`@plingjs/vue` 会带出另外两个包；显式列出是为了让版本在 lockfile 里一眼可见。生产环境需要把模型密钥留在服务端时，再加 `@plingjs/server`。

## 3. 应用入口只加两行核心接线

```ts{4,7}
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import "@plingjs/vue/style.css";
import App from "./App.vue";

const pling = createPling();
createApp(App).use(pling.plugin).mount("#app");
```

这一处负责注册 `v-tool` / `v-record` 等指令。忘记 `app.use(pling.plugin)` 时，业务页面照常工作，但 Agent 看不到任何动作。

## 4. 保留业务函数，只补动作声明

推荐先找最简单的一类按钮：它已经有 `@click`，业务逻辑也已经正确。不要为了接 Pling 把函数搬进 store 或重写。

改造前：

```vue
<button @click="closeTicket(ticket.id)">关闭工单</button>
```

改造后：

```vue
<button
  @click="closeTicket(ticket.id)"
  v-tool="{
    id: `close_ticket@ticket:${ticket.id}`,
    desc: '关闭指定工单（用 record 指定工单号）',
    kind: 'write',
  }"
>关闭工单</button>
```

业务实现一行没动。同类行内动作多于一条时，框架会折叠成一个 `(record)` 模板；
`desc` 写通用语义，具体目标由 `v-record` 的 id 提供。`v-tool` 只回答三件事：

| 字段 | 回答的问题 |
| --- | --- |
| `id` | Agent 执行时调用哪个稳定动作 |
| `desc` | 这个动作对业务意味着什么，模型靠它选对目标 |
| `kind` | 风险等级；是否需要确认由 `kind` / `confirm` 决定 |

### 输入框也一样

```vue
<input
  v-model="query"
  v-tool="{ id: 'search_tickets', desc: '按主题、客户或工单号搜索工单' }"
/>
```

Agent 填入内容时触发的是原生输入事件，`v-model` 照常更新；不需要额外写 `run`。

::: tip 什么时候才需要 `run`
元素本身的行为不足以表达业务动作时，例如自定义下拉、拖拽、上传或需要调用一个没有按钮的函数。主路径能靠真实点击 / 输入完成时，不要先写 `run`。
:::

## 5. 列表行补 `v-record`

如果页面里有列表，强烈建议同时声明每一行的数据：

```vue
<article v-for="ticket in tickets" :key="ticket.id" v-record="ticket">
```

这样模型既能看到动作 `close_ticket@ticket:T-1001`，也能读到 T-1001 的主题、客户、状态等字段，不需要从 DOM 文本猜“哪一行才是 T-1001”。

字段很多时用完整写法只暴露必要字段：

```vue
<article
  v-record="{
    data: ticket,
    id: ticket.id,
    label: `工单 ${ticket.id}`,
    fields: { 主题: ticket.subject, 客户: ticket.customer, 状态: ticket.status },
  }"
>
```

`v-record` 只增加“可读数据”，不会自动生成写动作，也不是权限系统。敏感字段应继续使用敏感值机制，或干脆不要暴露。

## 6. 页面放一个问答入口

```vue
<script setup lang="ts">
import { AgentDock } from "@plingjs/vue";
</script>

<template>
  <YourPage />
  <AgentDock title="页面助手" />
</template>
```

标签本身包含入口按钮、会话、确认、最近操作和限额水位。要提供业务快捷问法时再传 `:quick`，不需要自己搭聊天 UI。

## 7. 配模型

开发期可以直连任意 OpenAI 兼容服务：

```bash
# .env.local
VITE_AGENT_BASE_URL=https://api.deepseek.com/v1
VITE_AGENT_MODEL=deepseek-chat
VITE_AGENT_API_KEY=sk-…
```

浏览器直连被 CORS 拦下时，可以加开发期代理：

```bash
VITE_AGENT_BASE_URL=/llm/v1
VITE_AGENT_PROXY_TARGET=https://api.deepseek.com
```

::: warning 密钥边界
`.env.local` 只用于开发 / 测试。生产环境不要把模型密钥打进浏览器；让前端请求你们自己的薄 Node 层，由它用当前用户的 cookie / JWT / session 完成鉴权后再调用模型。见[薄 Node 网关](/guide/node-gateway)。
:::

## 8. 用覆盖率诊断找漏声明

Vite dev 首次挂载后，Pling 默认扫描一次页面。存在未声明控件时，控制台会提示数量和覆盖率：

```text
pling: 交互声明覆盖率 90% —— 1/10 个可操作控件还没有声明，Agent 看不到它们。
```

查看明细：

```ts
const report = pling.inspectCoverage();
console.table(report.targets);
```

每个漏声明控件只有两种处理方式：

1. **确实应该开放**：补 `v-tool`，写清 `desc` 与风险等级；
2. **不应该开放**：保持原样，或用 `data-pling-ignore` 标记给诊断看。

诊断不会自动注册动作或改变权限。**未声明，不兜底**是 Pling 的安全边界，不是遗漏。

更多细节见[交互声明覆盖率](/guide/coverage)。

## 9. 跑一条真实任务

先不要测试“能不能聊天”，直接测试业务结果：

| 说一句话 | 应该发生什么 |
| --- | --- |
| “筛选待处理工单，再搜索发票” | 筛选状态和搜索关键词都改变，列表正确收敛 |
| “关闭工单 T-1001” | 对应行变成已关闭，业务计数变化 |
| “导出全部工单” | 如果导出按钮未声明，Agent 应明确找不到该能力，而不是猜着执行 |

打开浮窗的“最近操作”，核对动作 id、参数、成功 / 失败与变更证据。不要只看模型的最后一句回复。

## 10. 上线前清单

- [ ] 模型密钥移出浏览器，请求改走薄 Node 层；
- [ ] 需要确认的写操作检查 `kind` / `confirm`；
- [ ] 敏感字段没有进入 `v-record` / 状态视图；
- [ ] 未声明控件是有意保留，而不是漏掉；
- [ ] 移除 `<AgentPanel>` 等调试 UI；
- [ ] 用真实任务回归动作、权限、审计和失败提示。

## 改动通常有多大？

| 位置 | 通常改动 | 是否必须 |
| --- | --- | --- |
| 应用入口 | `createPling()` + `app.use(pling.plugin)` | 必须 |
| 样式 | 引一次 `@plingjs/vue/style.css` | 必须 |
| 页面根 | 一个 `<AgentDock />` | 使用内置问答入口时 |
| 业务控件 | 原元素上增加 `v-tool` | 开放给 Agent 的控件必须 |
| 列表行 | 原元素上增加 `v-record` | 需要模型理解行数据时 |
| 业务函数 / store / 数据层 | 不改 | 不需要 |

## 常见误区

| 误区 | 正确做法 |
| --- | --- |
| 一开始给所有按钮都加声明 | 先完成一条高频闭环，再逐步扩大 |
| 为了接入先重写业务函数 | 保留原 `@click`，优先让 Agent 点击真实元素 |
| 用 `v-record` 把整个业务对象倾倒进上下文 | 只保留完成任务需要的字段 |
| 看到漏声明就一律补上 | 先判断这个能力是否应该开放 |
| 以为覆盖率 100% 就安全了 | 覆盖率不判断动作说明、风险等级或权限 |

## 下一步

- [快速上手](/guide/quick-start)：先跑一个现成项目
- [关键概念](/guide/concepts)：声明、快照、动作与会话
- [审批与信任分层](/guide/trust)：哪些动作需要确认
- [薄 Node 网关](/guide/node-gateway)：生产环境把密钥与鉴权留在服务端
