---
id: R-26
title: "用户记忆与自定义 Skill"
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 用户记忆与自定义 Skill

长期偏好不该靠用户在每次对话里重复输入。React 版 Pling 把用户维护的记忆和自定义 Skill 放在助手面板的“个人设置”中，并在模型请求时加入已启用的内容。

本章沿用客服工单场景：助手读取当前工单，参考回复偏好和退款核对流程，在页面原有的文本框里生成草稿。用户仍负责检查和发送。

<DemoPlayground id="assistant-memory-skills-react16" />

上方在线案例运行在 React 16.3，使用 `@plingjs/react/legacy` 验证无 Hooks 的接入路径。本章的 Hooks 配置适用于 React 16.8 及更新版本；React 16.3–16.7 项目可直接参考案例中的 `PlingProvider` 与 render props 写法，个人设置行为相同。

## 记忆和 Skill 能做什么

记忆适合保存“回复简洁、语气友好”这类长期偏好；Skill 适合保存“退款咨询先核对付款、套餐和使用次数”这类可重复的文字流程。记忆默认关闭。输入修改后会自动保存；清空立即生效，并提供 8 秒撤销。启用记忆时，默认开启的自动保存只识别“记住……”开头的明确请求，不会推断或归档普通聊天。新建 Skill 默认按当前请求和安全页面标签，以名称或关键词做本地匹配，每轮最多选 3 条；也可以设为全局。旧版保存的 Skill 为兼容起见仍全局生效。它们是用户维护的指导，不是可执行插件，也不会注册工具或改变权限。

案例中的页面只声明了工单记录和 `reply_draft` 填写动作，没有发送或退款动作。即使 Skill 写着“完成退款”，助手也没有对应能力可调用。

## 在 React 应用中配置

在应用入口创建 Pling 时给个人设置指定存储键。多账号共用同一浏览器时，使用账号标识隔离数据：

```tsx
import { createRoot } from "react-dom/client";
import { createPling, PlingProvider, AgentDock } from "@plingjs/react";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

createRoot(document.getElementById("root")!).render(
  <PlingProvider pling={pling}>
    <TicketPage />
    <AgentDock title="客服助手" />
  </PlingProvider>,
);
```

这段挂载代码适用于 React 18 及更新版本。React 16.8–17 使用同一棵组件树，但入口改用 `ReactDOM.render`；React 16.3–16.7 则使用下方的 `/legacy` 接入。

页面用 React 原有的数据流声明记录和输入控件：

```tsx
<PlingRecord value={{ id: ticket.id, label: ticket.subject, fields: ticket }}>
  {(ref) => <article ref={ref}>{ticket.subject}</article>}
</PlingRecord>

<PlingTool options={{ id: "reply_draft", action: "fill", desc: "填写回复草稿" }}>
  {(ref) => <textarea ref={ref} value={reply} onChange={updateReply} />}
</PlingTool>
```

`AgentDock` 使用与其他适配器相同的个人设置界面。配置和读取由入口及 Dock 处理，业务组件不需要自己维护一份记忆状态，也不需要在 `onChange` 中同步聊天偏好。

## React 16.3–16.7

旧版 React 没有 Hooks 时，个人设置能力仍然可用。对应案例使用 `@plingjs/react/legacy`、class 组件和 `ReactDOM.render`，通过 `PlingRecord` / `PlingTool` 的 render props 绑定真实 DOM 节点。它与本章展示的是同一个浏览器本地偏好能力；差异只在组件接入方式。

## 本机存储和请求边界

Pling 会先检测 `localStorage` 是否可访问、可读写。检测失败时不启用编辑界面；文本会自动保存，写入失败会明确提示。清空记忆立即写入，并提供 8 秒撤销。记忆上限为 2,000 个字符；最多 8 个 Skill，名称上限 80 个字符、说明上限 2,000 个字符。记忆保存检查拒绝的请求仍会随当前对话发送给模型，不要在聊天里粘贴密钥。

默认键为 `pling:assistant-preferences:v1`。启用的内容在模型请求前动态加入上下文，不会保存聊天记录，也不会跨设备同步。由于网页脚本和浏览器扩展可能访问同源存储，不要放入密码、密钥或敏感个人资料。相关文本会发送给应用所配置的模型服务。

禁用记忆或单条 Skill 后，下一次请求不再包含它；原文仍留在本机，直到用户编辑或删除。用户最新的指令优先，应用已有动作和确认规则不会因偏好而变化。

## 运行案例

```bash
pnpm dev:examples
```

打开 [React 16.3 在线案例](/demos/assistant-memory-skills-react16/?lang=zh)，或访问本地地址 `http://127.0.0.1:5191/demos/assistant-memory-skills-react16/?lang=zh`。源码和接入步骤在[案例页面](/zh/examples/assistant-memory-skills-react16)。React 19 的日常接入可直接使用 `@plingjs/react`；16.3–16.7 项目使用 `/legacy` 入口。
