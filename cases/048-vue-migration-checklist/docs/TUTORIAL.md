# 存量 Vue 项目接入清单

> 场景：把 Pling 接入一个已有的 Vue 3 项目。
>
> 这里不引入额外框架能力，只用一个干净的 Vue 页面验证：**最小接入到底要改什么，哪些东西不用改。**

## 1. 介绍

存量项目接入 Pling 时，业务代码通常已经能正常工作。不要先做“大改造”，而是挑一条高频、边界清楚的业务闭环：

> 客服人员打开工单列表 → 筛选待处理 → 搜索某个客户 → 关闭一张工单。

这条闭环在案例里是纯 Vue 本地状态实现的，没有 store、没有后端请求，也没有把业务函数改写成 tool。接入只增加声明和入口。

最重要的边界：

- **没有 `v-tool` 的控件，Agent 看不见。** 这不是遗漏兜底，而是安全边界。
- `v-record` 只负责让模型读懂“这一行是什么”，不会自动生成写操作。
- 覆盖率诊断只提示漏声明，不会偷偷增加动作。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-048-vue-migration-checklist dev
```

打开 `http://localhost:5205/demo/`。页面右上角的“导出全部工单”故意没有声明；其他业务控件都显式声明了。

如果要接真模型，在案例目录执行：

```bash
cp .env.example .env.local
# 填入 VITE_AGENT_BASE_URL / VITE_AGENT_MODEL / VITE_AGENT_API_KEY，然后重启 dev server
```

不填模型也能验证声明、动作清单和覆盖率诊断。

### 改动一：应用入口（2 行核心接线）

```ts
import { createPling } from "@plingjs/vue";
import "@plingjs/vue/style.css";

const pling = createPling();
createApp(App).use(pling.plugin).mount("#app");
```

### 改动二：页面入口（1 个标签）

```vue
<script setup lang="ts">
import { AgentDock } from "@plingjs/vue";
</script>

<template>
  <TicketBoard />
  <AgentDock title="工单助手" />
</template>
```

### 改动三：只声明业务动作

原来的按钮怎么办？保留原来的 `@click`，旁边补一句动作说明即可：

```vue
<!-- 之前 -->
<button @click="closeTicket(ticket.id)">关闭工单</button>

<!-- 之后：业务实现完全没动 -->
<button
  @click="closeTicket(ticket.id)"
  v-tool="{
    id: `close_ticket@ticket:${ticket.id}`,
    desc: '关闭指定工单（用 record 指定工单号）',
    kind: 'write',
  }"
>关闭工单</button>
```

同一类行内动作多于一条时，框架会把它们折叠成一条 `(record)` 模板：模型传
`{ record: 'T-1001' }`，执行器再拼回 `close_ticket@ticket:T-1001`。所以 `desc`
写通用语义即可；具体是哪一行由 `v-record` 的 id 提供。

搜索框同理。它是普通 `v-model` 输入框，所以 Agent 的 `type` 原语填入内容后，业务状态照常更新：

```vue
<input
  v-model="query"
  v-tool="{ id: 'search_tickets', desc: '按主题、客户或工单号搜索工单' }"
/>
```

## 3. 详细功能

### 3.1 一条业务闭环优先

第一次接入不要给整站所有按钮都加声明。推荐顺序：

1. 选一个每天都会用、结果容易判断的页面；
2. 只声明这条闭环里真正需要的 3–8 个控件；
3. 跑一条自然语言任务，确认动作能完成业务；
4. 再看覆盖率报告决定下一批声明。

案例里只开放了搜索、三个筛选和逐行关闭。报表导出仍然只能人工点击，原因不是“技术做不到”，而是当前没有把它纳入 Agent 的能力边界。

### 3.2 列表行用 `v-record` 说明“它是什么”

```vue
<article v-for="ticket in visibleTickets" :key="ticket.id" v-record="ticket">
```

模型能在动作清单里看到 `close_ticket_ticket(record)`，在记录区看到 T-1001 的主题、客户、状态和优先级；执行时把 `record` 填成 T-1001。它不需要从 DOM 文本里猜这一行是什么，也不会因为按钮文案都叫“关闭工单”而认错行。

### 3.3 未声明控件不兜底

案例右上角有一个普通按钮：

```vue
<button id="export_tickets" @click="exportTickets">导出全部工单</button>
```

它没有 `v-tool`，所以：

- `pling.registry.snapshot().actions` 里没有 `export_tickets`；
- 模型不能说“页面有导出能力”；
- 人点它仍然正常工作；
- `pling.inspectCoverage()` 会把它报告为 `missing`。

### 3.4 开发期覆盖率提示

案例的入口使用默认 `createPling()`。在 Vite dev 首次挂载后，控制台会提示：

```text
pling: 交互声明覆盖率 90% —— 1/10 个可操作控件还没有声明，Agent 看不到它们。
```

需要自己查看明细时：

```ts
const report = pling.inspectCoverage();
console.table(report.targets);
```

想强制开启或关闭自动提示：

```ts
createPling({ diagnostics: true });
createPling({ diagnostics: false });
```

### 3.5 与已有 store 的关系

这个案例故意不用 Pinia / Vuex。Pling 不依赖 store，也不要求把业务逻辑搬进 store。若项目已经有 store，状态暴露是另一项可选的只读能力；先把动作声明跑通即可。

## 4. API 参考

### `v-tool`

最常用的对象写法：

```ts
interface ToolOptions {
  id?: string;
  desc: string;
  kind?: 'read' | 'write' | 'danger';
  confirm?: boolean | 'always';
  action?: 'click' | 'fill' | 'select' | 'press' | 'hover';
  params?: ParamDeclaration;
  run?: (value?: unknown) => void | Promise<void>;
  available?: () => boolean | string | undefined;
}
```

本案例只用到 `id / desc / kind`，因为按钮的 `@click` 和输入框的 `v-model` 已经是真实业务实现。能不写 `run` 就不写，这样 Agent 执行与用户点击走的是同一条路径。

### `v-record`

```ts
type RecordValue =
  | Record<string, unknown>
  | {
      data: Record<string, unknown>;
      id?: string | number;
      label?: string;
      fields?: Record<string, unknown>;
    };
```

案例用完整写法，只暴露模型判断任务所需的字段，避免把整个对象不加选择地塞进上下文。

### `createPling({ diagnostics })`

- 省略：Vite dev 首次挂载自动扫描一次；测试和生产构建默认静默；
- `true`：强制开启；
- `false`：关闭自动提示，但 `inspectCoverage()` 仍可手动调用。

### `inspectCoverage()`

返回 `CoverageReport`，其中与本案例相关的是：

- `total`：扫描到的候选控件数；
- `declared`：直接声明了 `v-tool` 的数量；
- `missing`：未声明数量；
- `coveragePercent`：覆盖率；
- `targets`：未声明 / 容器级关联控件的明细。

## 5. 上线前检查

- 密钥不要进入浏览器；生产把模型请求改走 `@plingjs/server` 薄网关。
- 确定哪些动作需要确认；默认按 `kind` 推导，危险动作至少标 `danger`。
- 不要把 `<AgentPanel>` 等调试 UI 带进生产页面。
- 对新增控件重新跑一次覆盖率扫描；未声明的控件应当是有意保留的。
- 用“最近操作”核对动作 id、参数和业务结果，而不是只看模型最后一句回复。

## 6. 已知限制

- 本案例只覆盖原生按钮、输入框和列表；自定义组件需要开发者显式声明目标或 `run`。
- `v-record` 的字段是自然语言上下文，不是权限系统；敏感字段仍应使用敏感值机制或不要暴露。
- 覆盖率只说明“有没有声明”，不能证明动作说明准确、风险等级正确或业务已完整覆盖。
- 这个案例验证的是 Vue；其他框架需要各自的适配器，但共享同一套 core / agent 语义。
