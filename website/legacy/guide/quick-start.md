# 快速上手

这一页的目标：**5 分钟后，你能对着页面说一句话，然后看着它自己动手。**

::: tip 先看效果，不配置模型
不想先准备 API Key？打开[在线示例](/examples/)：左侧是真实源码，右侧是同一份源码运行的页面，
使用确定性的脚本模型，可以反复体验声明、执行、确认和最近操作。
:::

## 1. 先跑一个现成的

Pling 仓库里已经有一个完整可跑的 Todo 案例（纯 Vue + 本地 state，零框架代码）。
不用自己搭，先把它跑起来看效果：

```bash
pnpm install

# 起案例：@plingjs/case-017-vue-todo-records
pnpm --filter @plingjs/case-017-vue-todo-records dev     # 然后打开 /demo/
```

## 2. 配模型

在案例目录下建 `.env.local`（照抄同目录的 `.env.example`）：

```bash
# 任何 OpenAI 兼容的 /chat/completions 服务都能用
VITE_AGENT_BASE_URL=https://api.deepseek.com/v1
VITE_AGENT_MODEL=deepseek-chat
VITE_AGENT_API_KEY=sk-…          # 只放这里，不要写进 .ts
```

::: tip 不填也能起来
但面板会**直接告诉你缺什么**，而不是丢一个看不懂的 401。
开发期被 CORS 拦下，就加一层 dev server 代理（`VITE_AGENT_PROXY_TARGET`）。
:::

::: warning 密钥的边界
`.env.local` 只适合**开发 / 测试**。生产环境密钥不能进浏览器 ——
前端把请求发给你们自己的薄 Node 层，由它带着 cookie / JWT 去后端鉴权后再调模型。
代码上只差一处 `llm` 注入，业务组件一行都不用改（「部署」那一页还在写）。
:::

## 3. 写第一个声明

做一个按钮。**没声明的按钮，模型是看不见的**：

```vue{2}
<!-- 017 的 TodoToolbar.vue 那一版还写了 confirm: true（它一次改整张列表，值得问一句） -->
<button @click="todos.toggleAll()" v-tool="{ id: 'toggle_all', desc: '把所有待办标记为已完成' }">
  全部完成
</button>
```

## 4. 接上入口

应用入口两行：

```ts{4,6}
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import "@plingjs/vue/style.css";
import App from "./App.vue";

const pling = createPling();                              // 建实例：注册表 + 作用域 + 插件
createApp(App).use(pling.plugin).mount("#app");        // 装到应用上
```

页面里放一个标签：

```vue
<!-- 一个标签接完：入口、会话、事件流、确认、限额水位都在它里面 -->
<AgentDock title="Todo 助手" :quick="['把优先级最高的一件事标记完成']" />
```

刷新 → 点右下角浮窗 → 说「把所有待办标记完成」。
模型看到的动作清单里就有这一条，点它 **= 真的点了这个按钮**（不是模拟，就是 `@click` 走了一遍）。

## 跑起来之后看什么

| 位置 | 看什么 | 说明 |
| --- | --- | --- |
| 右下角浮窗 | **对话** 页签 | 问答入口（默认页签） |
| 浮窗 → **最近操作** 顶部 | 模型名 / 上下文水位（`上下文 320 / 8192（5734 起压缩）`） | 调试读数，不占对话空间；悬停能看到完整限额说明 |
| 浮窗 | **最近操作** 页签 | 框架从会话事件流读出来的每一步：动作 id、模型填的参数、成功 / 失败 / 被拦截、变更了什么 |
| 业务侧 | `@event` 回调 | 你自己的审计 / 上报（要落库就接这里） |
| 调试用 | `<AgentPanel />` | 把「模型此刻看到的快照」渲染成人能看的东西（**上线删掉**） |

对话页会把助手说明和最终回复按 Markdown 渲染，支持常见的标题、强调、列表、引用、代码、表格和链接；用户输入与错误提示保持纯文本。聊天 Markdown 不允许嵌入原始 HTML，详见[聊天组件参考](/reference/chat-ui)。

## 三个最常见的坑

| 现象 | 原因 |
| --- | --- |
| 控制台 `Failed to resolve directive: tool` | 忘了 `app.use(pling.plugin)`。页面照常能用，但 agent 一个动作都看不到 |
| 面板说「没有配置模型地址」 | `.env.local` 没建，或者改完没重启 dev server |
| 模型说「这个页面没有这个功能」 | 那个元素没有 `v-tool` —— **这不是 bug，是「未注册不兜底」** |

## 下一步

- [关键概念](/guide/concepts) —— 把刚才看到的三个词讲清楚
- [安装](/guide/installation) —— 接到你自己的项目里
