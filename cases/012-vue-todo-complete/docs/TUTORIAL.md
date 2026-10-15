# 案例 012 教程 · 完整版 Todo（基线：纯 Vue + 本地 state）

> 这是一个**对照组**。前面 008–011 都在证明「接入 pageelf 之后能干什么」，
> 012 反过来：先放下一个正常、完整、开发者愿意维护的 Vue 应用，业务组件一行框架代码都不加；
> 需要能力时**在外面加一层**（目前是纯聊天的 agent 入口），业务侧改动 = 0。
> 后面要讨论「接入该加什么、API 该长什么样、会不会显得啰嗦」时，以它为参照物。

## 介绍

一个「完整版 todo」该有的东西，这里都有：新增、勾选、内联编辑、删除、批量操作、
筛选、搜索、优先级、计数、持久化、重置。业务部分 29 个用例覆盖状态机和 DOM 两侧，
聊天入口另有 27 个（假模型，不联网）。

三个刻意的选择：

1. **业务零依赖**：`vue` 是业务唯一的依赖。没有 Pinia，没有路由，没有 UI 库。
2. **状态是一段代码，不是一个库**：`createTodos()` 是个纯工厂，返回响应式状态 + 动作，
   由根组件 `provide` 下去。以后换 Pinia，改的是这一个文件，组件只认 `useTodos()`。
3. **优先用原生控件**：勾选是真 `<input type="checkbox">`，优先级是真 `<select>`，
   编辑是真 `<input>`。不为了好看把它们换成 `div` + 自定义手势 ——
   键盘能操作、屏幕阅读器能读、以后要驱动也最省事。

在这之上，**外面加了一层纯聊天的 agent 入口**（右下角浮层）。两层是分开的：
业务代码一行没动，聊天那一层也不认识 Todo（详见本文档最后一节）。

## 快速上手

```bash
pnpm install
pnpm --filter @pageelf/case-012-vue-todo-complete dev     # 打开 /demo/
pnpm --filter @pageelf/case-012-vue-todo-complete test    # 56 个用例
```

想让右下角的聊天真的能答话：

```bash
cd cases/012-vue-todo-complete
cp .env.example .env.local     # 填 VITE_AGENT_API_KEY，重启 dev server
```

打开后试着走一遍：加一条 → 勾一条 → 双击改文案 → 换个优先级 → 切「未完成」→
搜「牙医」→ 清除已完成 → 刷新页面（数据还在）→ 点「重置为初始数据」。

## 详细功能

### 1. 功能清单

| 能力 | 入口 | 备注 |
| --- | --- | --- |
| 新增 | 顶部输入框 + 优先级 + 「添加」 | 回车或点按钮；空文本时按钮禁用 |
| 勾选完成 | 每行左侧复选框 | 可反复切换，终态明确 |
| 内联编辑 | 双击文本 / 点「编辑」 | 进入即聚焦并全选；回车保存、Esc 取消、失焦保存 |
| 删除 | 每行「删除」 | 正在编辑的那条被删时自动退出编辑态 |
| 批量完成 | 「全部完成 / 全部取消」 | 按当前状态决定语义，不会来回翻 |
| 清除已完成 | 「清除已完成（N）」 | 没有已完成时按钮禁用 |
| 筛选 | 三个胶囊按钮 | 每个都带自己那一档的数量 |
| 搜索 | 工具栏搜索框 | 大小写不敏感，与筛选**叠加** |
| 优先级 | 每行下拉 | 高 / 中 / 低，行左侧色条同步 |
| 计数 | 头部 + 底部 | 「共 N · 未完成 N · 已完成 N」 |
| 完成度 | 头部进度条 | 已完成 / 总数 |
| 持久化 | 自动 | 写 `localStorage`，刷新后还在 |
| 重置 | 底部「重置为初始数据」 | 回到内置的 6 条演示数据，并覆盖存储 |
| 聊天入口 | 右下角浮层 | 纯聊天（没有页面能力）；模型在 `agent.config.ts` 里配 |

### 2. 状态：一个工厂 + provide/inject

`src/composables/todos.ts` 里只有一个工厂函数，输入初始数据，输出状态和动作：

```ts
export function createTodos(options: TodosOptions = {}) {
  const items = ref<Todo[]>(...);
  const query = ref("");
  const filter = ref<Filter>("all");
  // ...
  return { items, query, filter, visible, counts, allDone, isFiltered, add, remove, toggle, /* ... */ };
}
```

根组件把它接进组件树，子组件按需取用：

```ts
// TodoApp.vue
provideTodos();

// 任意子组件
const todos = useTodos();
const { counts, visible } = todos;   // 解构出来的是 ref，模板里直接用
```

为什么是工厂而不是模块级单例：

- **测试不用挂组件**：`createTodos({ initial, persist: false })` 直接跑，15 个单测都是这么来的；
- **不会跨测试串状态**：单例在测试之间会互相污染，得额外写清理函数；
- **换 Pinia 是一条直线**：`createTodos()` 换成 `defineStore()`，`provideTodos()` 那一行删掉，
  组件里的 `useTodos()` 原地不动。

### 3. 状态机本身的约定

几个容易含糊、这里明确下来的点：

| 约定 | 为什么 |
| --- | --- |
| 新条目**排在最前** | 刚写完的东西一定看得见，不用滚动 |
| `toggle(id, done?)` 收终态参数 | 从 DOM 事件拿 `event.target.checked` 比「取反」更不容易出竞态 |
| `toggleAll(done?)` 不传参时按当前状态决定 | 一条没完成就全选，否则全取消 |
| 改成空白 = 不保存 | 编辑时误删文字回车，原文案保住，而不是变成一条空待办 |
| 删除正在编辑的条目会退出编辑态 | 否则会留着一个指向已删数据的输入框 |
| `reset()` 回到「构造时那份数据」 | 显式传了 `initial` 就回它（测试用），否则回内置演示数据 |
| id 形如 `t7`，接着已有编号排 | 可读；以后按 id 指某一条时也好看 |

### 4. 持久化

写 `localStorage`，键是 `pageelf:case-012:todos`；读的时候做三件事：

1. 解析失败 / 不是数组 / 空数组 → 用内置演示数据（不让一条坏数据把页面搞成空白）；
2. 写入失败（无痕模式、配额满）→ 静默降级，页面照常可用；
3. `createTodos({ persist: false })` 完全不碰存储（测试用）。

```ts
const items = ref<Todo[]>((options.initial ?? readStored() ?? seedTodos()).map((todo) => ({ ...todo })));
```

**踩坑记录**：测试里 `localStorage` 是 `undefined`。不是代码的问题 —— Node 22+ 自带一个
「未启用」的 `localStorage` 全局（要传 `--localstorage-file` 才生效），求值为 `undefined`，
并且**盖住了 jsdom 提供的那个**。解法在 `test/setup.ts`：用
`Object.getOwnPropertyDescriptor` 判断（不会触发 Node 那个 getter，也就不会刷 ExperimentalWarning），
缺失时补一个内存实现。

### 5. 两条测试线

| 文件 | 角度 | 例子 |
| --- | --- | --- |
| `test/todos.test.ts`（15） | 状态机 | 空文本不加、编辑改空白不保存、搜索与筛选叠加、持久化往返 |
| `test/app.test.ts`（14） | 人的操作 | 输入 + 回车新增、勾选框、切筛选、清空搜索、双击编辑 + 回车、Esc 取消、删除 |
| `test/todo-chat.test.ts`（17） | 聊天入口 | 点开才展开、一问一答、多轮历史、清空、**没配置时不发请求**、限额真的进了循环与 History、流式合成一个气泡、停止真的打断 |
| `test/agent-config.test.ts`（10） | 配置 | 缺什么就说缺什么、相对路径不需要 apiKey、五个限额的默认/覆盖/校验 |

前两条都便宜：状态机那条完全不用 DOM，DOM 那条只挂一个组件。
聊天那条**注入假模型**（`createChat({ llm })`），所以不联网、不花钱、可断言「模型收到了什么」。

## 接一个真模型来聊天

这一节是「接入对照」的结果：**业务 7 个组件一行没改**，加进来的是 3 个新文件。

```
agent.config.ts                  模型配置（改这里 / 或改 .env.local）
.env.example                     → 复制成 .env.local，填密钥
src/agent/chat.ts                接线：openai 适配器 → 重试链 → 会话
src/components/TodoChat.vue      浮层：事件流 → 气泡；输入 → session.send
demo/App.vue                     挂一个 <TodoChat />（1 行）
```

### 1. 模型配置：一个普通对象，不是黑盒

`agent.config.ts` 就从环境变量读几个值，没有任何魔法：

```ts
export const agentConfig: AgentConfig = {
  baseUrl: text(env.VITE_AGENT_BASE_URL, "https://api.deepseek.com/v1"),
  model: text(env.VITE_AGENT_MODEL, "deepseek-chat"),
  apiKey: text(env.VITE_AGENT_API_KEY, ""),   // 密钥只从 env 来，不写进代码
  temperature: num(env.VITE_AGENT_TEMPERATURE, 0.3),
  maxTokens: num(env.VITE_AGENT_MAX_TOKENS, 1024),
  systemPrompt: text(env.VITE_AGENT_SYSTEM_PROMPT, "你是这个 Todo 应用里的助手。…"),
};
```

`describeAgentConfig(config)` 判断这份配置能不能用，**不静默失败**：

| 情况 | 结果 |
| --- | --- |
| `baseUrl` 或 `model` 是空的 | `ready: false`，hint 直接点名缺哪个变量 |
| `baseUrl` 是 `http(s)://…` 但没 `apiKey` | `ready: false`，hint 说明要填 `VITE_AGENT_API_KEY` |
| `baseUrl` 是相对路径（`/llm/v1`） | `ready: true` —— 请求走本地代理 / 薄 Node 层，密钥在服务端 |

UI 上对应两件事：面板顶部一条横幅；硬要发送的话，直接把 hint 当作回复贴出来（**不发请求**）。

### 2. 直连还是走代理

浏览器直连第三方模型要看对方的 CORS 策略。实测：

| 服务 | 浏览器直连 |
| --- | --- |
| DeepSeek | ✅ 允许（`access-control-allow-origin` 会回显你的 origin） |
| OpenAI | ❌ 预检请求不返回 CORS 头，浏览器会拦掉 |

被拦的时候不用改代码，改 `.env.local` 走 dev server 代理：

```bash
VITE_AGENT_BASE_URL=/llm/v1
VITE_AGENT_PROXY_TARGET=https://api.openai.com
```

`vite.config.ts` 里就这一段（`/llm` → target，转发前把 `/llm` 前缀去掉）：

```ts
server: proxyTarget ? { proxy: { "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (p) => p.replace(/^\/llm/, "") } } } : undefined,
```

这条路径恰好就是**上线时的形态**：正式环境把 `VITE_AGENT_PROXY_TARGET` 换成你们自己的薄 Node 层
（它拿服务端的 cookie / JWT 去企业后端换模型调用权），前端代码一个字都不用改。

### 3. 为什么这就是「纯聊天」

```ts
// src/agent/chat.ts
const base = options.llm ?? createOpenAiLlm(config);        // 任何 OpenAI 兼容接口
const { llm } = createLlmChain({ base, model: config.model, telemetry });
return {
  session: createLocalSession({
    id: "todo-chat",
    llm,
    telemetry,
    systemPrompt: config.systemPrompt,
    // 注意这里没有 registry / policy —— 不绑页面
  }),
};
```

`registry`（页面注册表）不传，循环就自动切到聊天模式：不组装页面上下文、不注入任何动作、
也不等页面落定。**历史压缩、重试、熔断、事件流、token 统计全部照旧复用** ——
聊天和「操作页面」是这个循环的两种用法，不是两套实现。

顺带一个安全默认值：`policy` 不传时默认 `createPolicy(null)`，也就是一律拒绝。
「忘记传」不会变成「悄悄放行」。

### 4. 事件流就是 UI 的全部输入

`TodoChat.vue` 不碰 `session` 内部，只做两件事：

```ts
// 每个事件 → 一行气泡
const chat = createChat({ onEvent: (event) => { events.value = [...events.value, event]; } });
const lines = computed(() => toTranscriptLines(events.value));   // 框架给的映射（各 UI 适配器共用）

// 输入 → 会话
await chat.session.send(text);
```

所以这个浮层换成 React / 终端 / 微信通道，逻辑一模一样 —— 事件流是契约，渲染不是。

### 5. 这轮顺手修掉的三个循环问题（都有回归用例）

接入过程中在面板上看到「同一句话出现两遍」，顺着查出来的：

| 现象 | 原因 | 现在 |
| --- | --- | --- |
| 同一句回答显示两遍 | 最终回答既发了 `assistant` 又发了 `final` | 带动作的那轮才发 `assistant`（动手前的说明），最终回答只发 `final` |
| 追问「我刚才问了什么」答不上来 | 模型的回答没进历史 | 最终回答也 `history.append` |
| 每轮请求里 system 出现两份 | `[turnSystem, ...history.build()]`（历史里那份 + 每轮重建那份） | `history.build([turnSystem])` —— 只发一份 |

三条都有测试兜着：`packages/agent/test/chat-mode.test.ts` 的「多轮聊天」用例
断言第二轮请求里 `system` 恰好一条、且「第一条 / 第一答 / 那第二条呢」都在。

### 6. 上下文与轮数：五个数字，全部可配

| 环境变量（`.env.local`） | 默认 | 交到哪 | 管什么 |
| --- | --- | --- | --- |
| `VITE_AGENT_MAX_TURNS` | 10 | `LoopOptions.maxTurns` | 一次 `send()` 内最多几次模型往返（**不是**对话轮数） |
| `VITE_AGENT_CONTEXT_TOKENS` | 8192 | `HistoryOptions.maxTokens` | 整个对话的上下文预算 |
| `VITE_AGENT_RESERVE_FOR_OUTPUT` | 1024 | `HistoryOptions.reserveForOutput` | 先从预算里扣给输出 |
| `VITE_AGENT_COMPACT_RATIO` | 0.8 | `HistoryOptions.compactRatio` | 到「可用预算 × 比例」就压缩历史 |
| `VITE_AGENT_KEEP_RECENT` | 6 | `HistoryOptions.keepRecent` | 压缩后保留最近几条原文 |
| `VITE_AGENT_STREAM` | true | `OpenAiLlmConfig.stream` | 是否流式（`false` = 整体返回，网关不支持 SSE 时用） |

默认水位 = `(8192 − 1024) × 0.8` = **5734**（估算 token）。链路是一条直线：

```
.env.local → readLimits() → agentConfig.limits → createChat() → createLocalSession({ maxTurns, history }) → 循环 / History
```

面板上挂着实时水位：底部那行是 `上下文 1234 / 8192（5734 起压缩）`；
鼠标停在模型徽标上，能看到 `describeLimits()` 生成的整份限额。

填错了**不静默**：`checkLimits()` 点名是哪个变量 —— `compactRatio` 不在 `(0, 1]`、
预留比预算还大、`maxTurns` 不是正整数，`describeAgentConfig()` 直接判 `ready: false`
并在面板上给出修复提示。

两个 `…TOKENS` 别混：

| | 是什么 | 调大的后果 |
| --- | --- | --- |
| `VITE_AGENT_MAX_TOKENS` | 发给模型的 `max_tokens`，**单次响应**最多写多少 | 单条回答更长 |
| `VITE_AGENT_CONTEXT_TOKENS` | **整个会话**的窗口，装多少历史 | 能聊更久才触发压缩 |

还有一点：压缩不是免费的 —— 触发时会额外调一次模型（只输出摘要），
这次调用同样计入面板的「N 次调用」和 `telemetry` 的成本估算。

### 7. 停止 与 流式

两件事都是「过程」，所以它们挂在模型接口的第三个参数上（`LlmCallOptions`），不是塞进返回值：

```ts
type Llm = (messages, tools, options?: LlmCallOptions) => Promise<LlmResult>;
interface LlmCallOptions {
  signal?: AbortSignal;              // 取消：透给 fetch，请求真的会停
  onDelta?: (text: string) => void;  // 流式：每段增量回调一次
}
```

**停止**：面板上的「停止」就是 `session.cancel()`，它一路走到 `loop.abort()` → `AbortSignal` → `fetch`。
被取消时循环发的是 `cancelled` 事件（不是 `error`）—— 面板上就不该出现一条红色故障。
另外两条约定：取消**不重试**（重试也会被立刻再取消一次），**不算熔断器的失败**
（否则用户点几次停止就把模型「熔断」了）。

**流式**：每段增量发一条 `assistant_delta`，最后仍然用完整的 `final` 收口。
「增量要追加、收口要替换」这套规则在框架的 `toTranscriptLines()` 里，面板只负责画 ——
所以 `TodoChat.vue` 里没有一行流式相关的代码，只有一个 `line--streaming` 的 CSS 光标。

实测（真的 DeepSeek）：一次 161 字的回答采到 6 个不同的中间长度；中途点停止，41 个字符已经显示出来、
点下去立刻停住，界面上留半句 + 一行「已取消」，没有错误弹窗。

网关不支持 SSE 时在 `.env.local` 里关掉：`VITE_AGENT_STREAM=false`。

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `VITE_AGENT_STREAM` | true | 关掉就走整体返回（`stream: false`）。流式下超时是**空闲超时**，长回答不会被总时长掐断 |

## API 参考

### 聊天这一层（案例自己的代码）

| 位置 | 导出 | 说明 |
| --- | --- | --- |
| `agent.config.ts` | `agentConfig` | 当前生效的模型配置（从 `VITE_AGENT_*` 读），含 `limits` |
| | `readLimits(env?)` | 从环境变量读限额（纯函数，测试可直接传对象） |
| | `checkLimits` / `describeLimits` / `compactAt` | 限额校验 / 一句话描述 / 压缩水位计算 |
| | `describeAgentConfig(config?)` | `{ ready, hint }`；`hint` 是「缺什么、哪里不对、怎么补」 |
| `src/agent/chat.ts` | `createChat(options?)` | → `{ session, telemetry, model, readiness, limits }` |
| `src/components/TodoChat.vue` | `<TodoChat>` | props：`title?` / `defaultOpen?` / `createSession?` |

```ts
interface ChatOptions {
  config?: AgentConfig;      // 不传就用 agentConfig
  llm?: Llm;                 // 注入模型（测试用假的；上线换成走薄 Node 层的实现）
  telemetry?: Telemetry;     // 不传自己建一个
  onEvent?: (event: SessionEvent) => void;
}
```

`createSession` 是留给测试的缝：`mount(TodoChat, { props: { createSession: (onEvent) => createChat({ llm: 假模型, onEvent }) } })`。

### `createTodos(options?)`

```ts
interface TodosOptions {
  initial?: Todo[];    // 初始数据（不传则读存储，再退到内置演示数据）
  persist?: boolean;   // 是否写 localStorage，默认 true
}
```

返回：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `items` | `Ref<Todo[]>` | 全部待办 |
| `visible` | `ComputedRef<Todo[]>` | 过滤 + 搜索之后的结果 |
| `counts` | `ComputedRef<{ total, active, completed }>` | 三个计数 |
| `allDone` / `isFiltered` | `ComputedRef<boolean>` | 「是否全部完成」「当前是否处于筛选态」 |
| `query` / `filter` | `Ref<string>` / `Ref<Filter>` | 搜索词 / 筛选档位 |
| `draft` / `draftPriority` | `Ref<string>` / `Ref<Priority>` | 新增表单 |
| `editingId` / `editingText` | `Ref<string \| null>` / `Ref<string>` | 内联编辑 |
| `add(text?, priority?)` | `(string, Priority) => Todo \| null` | 返回新建的那条；空文本返回 `null` |
| `remove(id)` | `(string) => boolean` | 是否真的删掉了 |
| `toggle(id, done?)` | `(string, boolean?) => void` | 不传 `done` 则取反 |
| `updateText(id, text)` | `(string, string) => boolean` | 空文本返回 `false` 且不改 |
| `setPriority(id, priority)` | | |
| `toggleAll(done?)` | | 不传则按当前状态决定 |
| `clearCompleted()` | `() => number` | 返回删掉了几条 |
| `startEdit` / `commitEdit` / `cancelEdit` | | 内联编辑三件套 |
| `setFilter` / `setQuery` | | |
| `reset()` | | 回到「构造时那份数据」，并覆盖存储 |

### `provideTodos(todos?)` / `useTodos()`

```ts
provideTodos(createTodos())   // 根组件：不传就现建一个
const todos = useTodos()      // 子组件：拿不到会明确抛错，不会静默变成空对象
```

## 已知限制

- **状态只活在组件树里**：不持久化的东西（搜索词、筛选档、正在编辑哪条）刷新即丢。这是刻意的。
- **没有撤销 / 历史**：删错了只能靠「重置」（会丢掉所有改动）。
- **没有排序**：固定「新条目在最前」，按创建时间倒序。
- **没有分组 / 标签 / 截止日期**。
- **搜索是朴素的 `includes`**：没有模糊匹配、没有分词。
- **没有后端**：纯本地，换设备就没了。
- **优先级只有三档且没有排序语义**：色条 + 下拉，不参与列表排序。
- **聊天没有页面能力**：它不能替你加一条待办，也不该声称做了。这正是刻意的分界 ——
  纯聊天只证明「不碰业务也能接上模型」；要让 agent 真的动手，得有下一版的元素级声明。
- **聊天不落盘**：刷新即丢（会话在内存里）；也没有跨会话记忆。
- **`VITE_*` 会进浏览器包**：`.env.local` 里的密钥对访问者可见。测试期直连可以接受，
  正式上线走薄 Node 层（`baseUrl` 用相对路径），密钥留在服务端。
- **改 `.env.local` 要重启 dev server**：vite 只在启动时把 env 注入 `import.meta.env`
  （改 `agent.config.ts` 本身倒是走热更新）。
- **限额是全局的**：一次会话一套数字，没做「按会话 / 按场景」分别配。
- **流式下仍有一段「静默期」**：从发请求到第一个 token 之间没有反馈（只有「运行中…」）。
- **流式途中重试会从头再来**：连接中途断掉时 `withRetry` 会重发整个请求，界面上的半句会在
  `final` 到达时被权威文本纠正（最终内容一定对，中间那一下可能闪）。
