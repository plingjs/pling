# 在聊天窗口里配置模型

## 1. 介绍

对应能力：`AgentDock` / `AgentInline` 的 `modelSettings`。

这个案例给页面增加一个**可选的**模型设置入口。业务页面仍是一个普通 Vue Todo；唯一变化是问答入口多了一条配置。它解决两个具体问题：

- 在线演示或内部工具不想把模型密钥写进前端构建时，允许访问者填写自己的 OpenAI 兼容端点。
- 企业网关托管模型时，只展示当前连接信息，不提供修改入口，也不把密钥交给页面。

## 2. 快速上手

```bash
pnpm --filter @plingjs/case-076-vue-model-settings dev
```

1. 打开右下角助手。
2. 切到 **Activity**（中文界面为 **运行**）。
3. 点运行界面顶部显示模型名的徽标，展开模型设置。执行记录不会被隐藏。
4. 填写模型地址、模型名和 API key。
5. 点 **Save and start new chat**。

保存后，旧会话停止，聊天记录清空，新模型立即接管下一条消息。

想看模型实际收到了什么，先在对话里发送一条消息，再回到 **Activity**，点“执行记录”标题旁的“诊断信息”。当前案例已经同时开启 `<AgentDock debug>`；没有开启时不会出现这个入口。

运行界面只有一个连续容器。模型设置、执行记录和诊断信息是其中的不同区域，不是三个互相替换的页面。打开设置或诊断时，执行记录仍然保留在同一处。

## 3. 最小接入

默认关闭，不写任何属性时行为与以前完全一致。需要用户自行填写模型时，只加一行：

```vue
<AgentDock debug :model-settings="{ mode: 'byok', persist: 'session' }" />
```

只在 Activity 中展示应用托管配置：

```vue
<AgentDock model-settings="readonly" />
```

应用级统一开启也可以：

```ts
createPling({
  agent: {
    modelSettings: { mode: "byok", persist: "session" },
  },
});
```

组件属性优先于应用级配置。

## 4. 三种模式

| 模式 | 入口内容 | 适用场景 |
| --- | --- | --- |
| `off`（默认） | 不显示 | 绝大多数生产应用 |
| `readonly` | 只展示地址、模型与“由应用托管” | 服务端网关固定模型和密钥 |
| `byok` | 可填写地址、模型、API key | 本地工具、可信内网、演示页 |

`byok` 是 **Bring Your Own Key** 的缩写：模型地址、模型名和密钥由访问者提供，而不是由应用构建时写死。

`byok` 不适用于公开 SaaS：浏览器持有 provider key 时，页面脚本、扩展、错误上报和 DevTools 都可能读到它。公开演示应走同源网关，参考 `docs/MODEL-ACCESS-01.md`。

当前 `modelSettings` 只有两个参数，没有第三项隐藏开关：

```ts
type ModelSettingsSetting =
  | "off"          // 默认，不显示入口
  | "readonly"     // 只展示应用托管的连接
  | {
      mode: "byok";
      persist?: "memory" | "session";
    };
```

## 5. 密钥保存在哪里

默认：

```vue
<AgentDock :model-settings="{ mode: 'byok' }" />
```

密钥只存在当前组件的内存里，刷新页面即丢失，不会进入 `localStorage`。

如果确实需要跨刷新保留到标签页关闭：

```vue
<AgentDock :model-settings="{ mode: 'byok', persist: 'session' }" />
```

此时配置写入 `sessionStorage`，键名是 `pling:model-settings`。框架不支持把密钥写入 `localStorage`。

`persist` 只有两种取值：

| 值 | 生命周期 | 适用情况 |
| --- | --- | --- |
| `memory`（默认） | 当前运行时，刷新页面即丢失 | 一次性演示、最保守的本地工具 |
| `session` | 当前标签页，关闭标签页即清除 | 演示时不想反复填写，但仍不接受长期持久化 |

`readonly` 没有可持久化的用户密钥，因此即使传入 `persist` 也会按 `memory` 处理。

## 6. 保存时发生了什么

模型调用链在运行时创建时确定。保存新连接不会在飞行中的请求上偷换配置，而是：

1. 取消旧会话；
2. 清空确认与人工接力队列；
3. 清空对话、连续性与诊断记录；
4. 用新配置创建同一个入口下的新 runtime；
5. 回到 Chat，显示一条“已切换模型”的提示。

因此不会出现“旧请求的 tool call 落到新模型上下文”这种混合状态。

## 7. 校验与失败

保存前会做三项本地校验：

- 模型地址不能为空；
- 模型名不能为空；
- `http(s)://` 直连地址必须提供 API key。

相对地址（如 `/api/llm/v1`）可以不带 key，因为它走同源网关。保存后如果配置仍不完整，Activity 会显示框架的 `NOT_CONFIGURED` 诊断，而不会发出一个注定失败的请求。

## 8. 与注入 LLM 的关系

如果应用已经传入了自己的 `llm`（脚本模型、企业网关或测试替身），`byok` 入口会自动隐藏。此时页面无法用一组输入替换掉应用注入的模型来源；`readonly` 仍可用于展示托管状态。

### 8.1 为什么看不到诊断内容

诊断检查器默认关闭。只开启模型设置不会同时打开它；需要在同一个入口显式写：

```vue
<AgentDock debug :model-settings="{ mode: 'byok', persist: 'session' }" />
```

打开助手，切到 **Activity**，再点“执行记录”标题旁的“诊断信息”，就能看到：

- 当前页面投影：动作、区域、记录、页面身份；
- 通过 `useAgentState` 暴露的只读状态；
- 每次模型调用真实收到的 system / user / assistant / tool messages；
- 随请求发送的 tools、模型响应，以及调用发生时的页面快照。

“模型调用”记录只会在真正发送过一次对话后出现；只打开面板时能看到当前页面快照，但调用列表仍是空的。状态区也只会显示页面主动暴露的视图。本案例的 `TodoApp.vue` 用 `useAgentState("todo", ...)` 暴露了数量、未完成数和条目列表。

模型调用默认保留最近 20 次。每次调用都有一行摘要，但默认只展开最新一条；完整的 messages、tools、response 和请求时页面快照只在展开时挂载。可以用 `<AgentDock :debug="{ maxCalls: 8 }">` 收紧保留数量。

聊天历史不能替代诊断记录：它没有 system prompt、页面投影、tools schema、工具原始回执和请求快照。上一轮工具失败导致下一轮误判时，只有调用记录能解释原因。

### 8.2 界面语言与回答语言

框架的页面脚手架和工具说明保持英文。当 `pling.ui.locale` 是中文时，运行时会在系统提示词末尾追加一句明确约束：用中文写面向用户的解释和最终回答，除非用户最近一条消息使用了其他语言，或明确要求其他语言。`pling.ui.setLocale("zh-CN")` 后不需要重建会话，下一条消息就会生效。

这条约束排在最后，但“跟随用户最近一条消息”仍是基础规则；用户明确要求英文时，回答仍用英文。

## 9. 验证

```bash
pnpm --filter @plingjs/case-076-vue-model-settings test
pnpm --filter @plingjs/case-076-vue-model-settings typecheck
```

手动检查：

1. 将 `persist` 改成 `memory`，保存后刷新页面，确认密钥输入框为空。
2. 保持 `persist: "session"`，刷新同标签页，确认地址、模型和密钥被恢复。
3. 不填 API key 保存一个 `https://` 地址，确认出现校验提示。
4. 在一次对话进行中打开设置，确认保存按钮禁用。
5. 点开设置后再点“诊断信息”，确认执行记录和执行时间线仍然存在。

## 10. 已知限制

- 表单只支持 OpenAI 兼容接口，不支持任意协议。
- 自定义请求头、代理和额外请求体仍由开发者的 `config` / 注入 `llm` 负责。
- `readonly` 只展示信息，不能切换模型别名。
- 该入口是工具，不是多租户密钥托管系统。
