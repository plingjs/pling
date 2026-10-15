# 案例 014 教程 · 页面里只留一个标签（`<AgentDock />`）

> 目标读者：把 agent 接进自己 Vue 项目的前端工程师。
> 这一版回答的是「**接线太啰嗦**」：013 里 `App.vue` 那 50 行业务无关的代码，怎么变成一行。

---

## 介绍

### 013 的问题

013 跑通了，但 `demo/App.vue` 里全是这种代码：

```ts
const agent = createPageAgent({ registry: pageelf.registry, gate: () => gateEnabled.value, ... });
const events = shallowRef([]);
const pending = ref(null);
const running = ref(false);
const usage = computed(...);
async function send(text) { ... }
onUnmounted(() => offChange());
```

这些**没有一行是业务**：建会话、接事件流、管确认队列、算上下文水位、布局左右分栏 ——
每个接入方都要抄一遍，抄错一处就是「点了没反应」。013 里还有个 180 行的 `agent.config.ts`。

### 014 的做法：能协议化的都进框架，剩下的给一个标签

```vue
<script setup lang="ts">
import { AgentDock } from "@pageelf/vue";
const QUICK = ["把「给猫买猫粮」标记为完成，然后新增一条「周五团建」"];
</script>

<template>
  <TodoApp />
  <AgentDock :quick="QUICK" />
</template>
```

**业务组件一行没改**（和 013 逐字相同，元素上还是那些 `v-tool`），
聊天入口回到 012 那种悬浮按钮 + 抽屉。

---

## 快速上手

```bash
pnpm install
cp .env.example .env.local     # 填 VITE_AGENT_API_KEY；重启 dev server（vite 只在启动时读 env）
pnpm --filter @pageelf/case-014-vue-todo-dock dev
```

右下角出现「问助手」按钮 → 点开 → 说一句话 → 左边的 Todo 真的变了。

### 三处代码，就是全部

| 文件 | 内容 |
| --- | --- |
| `demo/main.ts` | `const pageelf = createPageelf();` + `app.use(pageelf.plugin)` |
| `demo/App.vue` | `<AgentDock />`（外加两句推荐指令） |
| `.env.local` | 模型地址 / 名字 / 密钥（框架自己读，见下） |

---

## 详细功能

### 1. 一个标签背后发生了什么

`<AgentDock>` 里做的事，全部**不需要**应用再写一遍：

| 它负责 | 怎么做 |
| --- | --- |
| 拿到页面能力 | `usePageelf()` 注入 —— 页面里写了 `v-tool` 的元素就是候选动作 |
| 建会话 | `createAgentRuntime()`：模型调用链（重试 / 熔断 / 观测）→ 确认闸门 → 会话循环 |
| 事件流 | 收 `SessionEvent`，交给 `<AgentChat>` 渲染（调用 / 结果 / 流式 / 错误 / 取消） |
| 确认闸门 | 面板上的「确认」开关；危动作停下等你点「批准本次」 |
| 上下文水位 | 算 token、显示「8192（5734 起压缩）」、到水位自动压缩历史 |
| 悬浮入口 | 按钮 + 抽屉；`position: fixed`（不参与文档高度，见下面的坑） |
| 未配置提示 | 把「缺什么、怎么补」当成一条回复贴出来，而不是给个 401 |

> 面板类 UI 必须 `position: fixed`。参与文档高度会让「滚动 → 内容变化 → 文档变高变矮 →
> scrollTop 被夹回」形成自咬回路（006 时就踩过，012 的浮层也是这么写的）。

### 2. 配置从哪来：三层，谁都能覆盖谁

```
框架默认值  ←  .env.local 的 VITE_AGENT_*  ←  显式传的（createPageelf({ agent }) / <AgentDock :config>）
```

- **框架默认值**故意留空 `baseUrl` / `model`：框架不替应用假定用哪家模型。没填就在面板上直说。
- **`.env.local`**（推荐）：`VITE_AGENT_BASE_URL` / `MODEL` / `API_KEY` / `TEMPERATURE` /
  `MAX_TOKENS` / `STREAM` / `SYSTEM_PROMPT` + 五个限额。密钥不落代码。
- **显式覆盖**只写想改的字段：

  ```ts
  // main.ts：应用级（写一次，所有页面生效）
  createPageelf({ agent: { config: { model: "qwen-plus", limits: { maxTurns: 6 } } } });

  // 或者某个页面上
  <AgentDock :config="{ systemPrompt: '你是客服助手。' }" />
  ```

- **角色说明是追加不是替换**：`systemPrompt` 会接在框架操作规则之后（`composeSystemPrompt`）。
  整段替换掉框架规则，模型就会开始编动作 id。

> **实测**：不填 `systemPrompt` 时，模型会**中英混说**（「I'll mark that task complete」）。
> 框架规则管的是「怎么操作」，不管「用什么口吻」—— 所以建议在 `.env.local` 里填一句角色说明
> （`.env.example` 里给了现成的）。模板换成别的语言时同理。

### 3. 面板上的东西（都能关掉/替换）

- **问助手**：悬浮按钮；运行中带一个小黄点。
- **模型徽标**：鼠标悬停显示整份限额（上下文 / 预留 / 压缩水位 / 每轮上限）。
- **确认**：写动作的确认闸门开关。**应用级开了就是开了**，面板只能看到它、关不掉。
- **清空**：清掉当前会话（历史与事件流）。
- **收起**：合上抽屉。
- **推荐指令**（`:quick`）：几个小按钮，点一下等于把那句话发出去 —— 也就是产品里的「推荐问法」。
- **底部一行**：上下文用量 + 调用次数 + 重试次数。

### 4. 什么时候**不要**用它

要自定义 UI（左侧栏、独立页面、IM 里跑同一套循环）时，用两个更底层的零件自己搭：

```ts
import { AgentChat, createPageelf } from "@pageelf/vue";        // 纯展示
import { createAgentRuntime } from "@pageelf/agent";            // 会话接线

const runtime = createAgentRuntime({ registry: pageelf.registry, config });
// 然后：runtime.session.send(text) / runtime.session.events() / runtime.approvals.reply(true)
```

`<AgentDock>` 就是这两样外面套了个浮层，不是必经之路。

### 5. 测试线

- `test/dock-flow.test.ts`（3 个用例）：挂**真实的 `demo/App.vue`**，模型换成脚本模型 ——
  点开悬浮按钮 → 输入 → 提交 → 左边列表真的变了。这条过了，说明「一个标签接完」是通的。
- `test/page-tools.test.ts` / `test/agent-flow.test.ts`：动作清单与循环层（从 013 继承）。
- `test/real-model.test.ts`（2 个用例，默认跳过）：真模型跑这个页面本身。

  ```bash
  PAGEELF_REAL_MODEL=1 pnpm --filter @pageelf/case-014-vue-todo-dock test real-model
  ```

  这一层抓到的两个问题，都进了框架的默认提示词（详见 `packages/agent/src/prompt.ts` 规则 7 / 8）：

  | 现象 | 原因 | 处置 |
  | --- | --- | --- |
  | 动画面前说英文 | 没有语言约定，框架规则只管操作 | 规则 7：全程用与用户相同的语言 |
  | 刚清完就道歉「这个应用里没有删除已完成待办的动作」 | 清完 → 该动作从清单里消失 → 模型认为它不存在 | 规则 8：动作消失≠没生效，以工具返回为准 |

  另外模型可能**顺手切了筛选**（它就留在那儿了）：断言要看底部计数（`共 4 条 · 未完成 4`），
  不要看列表行数 —— 这也是「状态暴露」要解决的问题（下一版）。

---

### 6. 排错：`.env.local` 明明填了，面板却说「没有配置模型地址」

框架是**自己**去读 `.env.local` 的（`packages/vue/src/env.ts` 的 `readViteEnv()`），而 Vite 是按
**编译后的源码文本**匹配 `import.meta.env` 才决定要不要注入：

- dev：往每个模块头部拼一行 `import.meta.env = { ...VITE_* }`；
- build：把它静态替换成字面量。

所以这个表达式只能写成 `import.meta.env`，不能先存进变量：

```ts
// ✅ 编译后还是 import.meta.env —— Vite 认得出
const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;

// ❌ 编译后变成 const meta = import.meta; meta.env —— 注入不发生，配置静默变空
const meta = import.meta as unknown as { env?: Record<string, unknown> };
```

排查顺序：

1. `.env.local` 在**案例根目录**（不是 `demo/` 里），键名以 `VITE_` 开头；
2. 改完 `.env.local` 要**重启** dev server（Vite 不热更 env 文件）；
3. 还不行就绕开 env：`createPageelf({ agent: { config: { baseUrl, model } } })` 或组件上 `:config`；
4. 这条约束有测试守着（`packages/vue/test/env.test.ts` 用 tsc 编译一遍 `env.ts` 看产物），改坏了会红。

## API 参考

### `<AgentDock />`

| prop | 默认 | 说明 |
| --- | --- | --- |
| `title` | `页面助手` | 面板标题 |
| `placeholder` / `emptyHint` | 内置文案 | 输入框提示 / 空态提示 |
| `quick` | `[]` | 推荐指令（字符串数组），点一下即发送 |
| `defaultOpen` | `false` | 初始是否展开 |
| `config` | — | 覆盖模型配置（只写想改的字段） |
| `llm` | — | 注入模型（测试 / 薄 Node 层） |
| `gate` | — | 确认闸门（应用级策略，组件上传不了） |
| `gateEnabled` | `false` | 闸门初始开关 |
| `registry` | — | 一般不用传，自动用 `app.use` 装的那个 |

事件：`@event="(e: SessionEvent) => ..."`（审计 / 日志）、`@open="(open: boolean) => ..."`。
实例上还暴露了 `runtime` 与 `send(text)`（`ref` 拿到后可以程序化发消息）。

### `createPageelf(options?)`

```ts
createPageelf({ onWarn, registry, agent });   // 推荐
createPageelf(registry, { onWarn });          // 老写法照旧
```

| `agent`（`AgentSetup`） | 说明 |
| --- | --- |
| `config` | 模型配置覆盖（`AgentConfigOverrides`，逐项覆盖） |
| `llm` | 注入模型实现 |
| `gate` | 确认闸门（策略） |
| `policy` / `telemetry` / `onEvent` / `onApproval` / `approvalTimeoutMs` / `id` | 直接透传给 `createAgentRuntime` |

### `@pageelf/agent` 里新增的两块

| 导出 | 作用 |
| --- | --- |
| `createAgentRuntime({ config, registry?, llm?, gate?, ... })` | 一份配置 → 一条会话（`session` / `approvals` / `telemetry` / `readiness` / `limits`） |
| `resolveAgentConfig({ env, config })` | 三层合并：默认值 ← 环境变量 ← 显式传的 |
| `readAgentConfig(env)` / `readAgentLimits(env)` | 纯函数读环境变量（浏览器读 `import.meta.env`，Node 读 `process.env`） |
| `describeAgentConfig(config)` | `{ ready, hint }`：缺什么、去哪儿补 |
| `composeSystemPrompt(role, base?)` | 角色说明**追加**在框架规则之后 |
| `compactAt(limits)` / `describeLimits(limits)` / `checkAgentLimits(limits)` | 水位与限额校验 |

---

## 已知限制

- **仍然没有状态暴露**：模型看不到列表数据，只有动作说明 —— 「还有几条没完成」答不准，下一版做。
- **行内动作仍随行数增长**：39 个动作 = 6 行；`v-scope` 裁剪 / 记录级动作还没用上。
- **悬浮入口自带一套面板 UI**：深度定制要自己用 `<AgentChat>` + `createAgentRuntime()`（不算限制，是分档）。
- **动作消失会让模型犯迷糊**：已用提示词规则 8 缓解，但根治要等「不可用也要带原因」（`docs/PERCEPTION-01.md` 的 S1）。
- **`<AgentDock>` 只处理一页一会话**：多会话 / 多页签 / 跨页导航还没设计。
