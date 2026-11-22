---
id: V3-26
title: "用户记忆与自定义 Skill"
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 用户记忆与自定义 Skill

如果客服人员每次都要提醒助手“回复简短一些”“退款前先核对已使用课次”，对话很快就会变得重复。个人设置可以把这类长期偏好留在当前浏览器，让后续请求按需使用。

本章会用 Vue 3 做一个客服回复案例：页面暴露当前工单和回复草稿；用户在助手的“个人设置”里添加一条记忆和一个退款 Skill；助手参考两者起草回复，草稿写入页面的真实文本框，仍由用户检查和发送。

<DemoPlayground id="assistant-memory-skills-vue3" />

## 先分清这两种内容

| 设置 | 适合放什么 | 默认行为 |
| --- | --- | --- |
| 记忆 | 长期偏好、稳定背景，例如“回复简洁，语气友好” | 默认关闭；用户填写并启用后生效，可自动保存明确的“记住……”请求 |
| 自定义 Skill | 可复用的文字流程，例如“退款咨询先核对付款和使用次数” | 用户创建；可按请求匹配，也可设为全局使用 |

这里的 Skill 是存放在个人设置里的纯文本操作提示，不是可执行代码、npm 包或 Agent Skill 规范，也不会新增一条页面动作。普通聊天不会被收集或自动总结成记忆。新建 Skill 默认由 Pling 在本地根据名称和关键词，匹配当前请求与页面安全标签；每轮最多选 3 条，不会为此额外调用模型。旧版保存的 Skill 为兼容起见仍按全局规则使用。

## 跟着案例操作

1. 打开助手面板，进入“个人设置”。
2. 启用记忆，填写页面给出的回复偏好。输入修改会自动保存。
3. 新建一个 Skill，把示例退款核对步骤和匹配关键词写进去。
4. 回到聊天，发送“按我的记忆和退款 Skill 起草回复”。
5. 检查页面中的回复草稿；关闭记忆或 Skill 后再问一次，比较结果。

这个页面只声明了读取工单和填写草稿的能力。它没有发送消息或执行退款的动作，因此记忆和 Skill 不会把“起草”扩大成“发送”或“退款”。

记忆默认关闭。自动保存开关默认开启，但只保存用户明确说“记住……”的内容，不会从普通聊天中推断或归档记忆。编辑会在短暂停止输入后自动保存；清空立即生效，并提供 8 秒撤销。

## 接入到 Vue 3 应用

`profileStorageKey` 在应用初始化时设置，用于隔离不同应用或不同登录用户的本机偏好：

```ts
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

createApp(App).use(pling.plugin).mount("#app");
```

页面仍按普通 Vue 方式声明数据和控件：

```vue
<article v-record="{ data: ticket, label: ticket.subject }">
  <!-- 工单内容 -->
</article>

<textarea
  v-model="reply"
  v-tool="{ id: 'reply_draft', action: 'fill', desc: '填写回复草稿' }"
/>

<AgentDock title="客服助手" />
```

个人设置通过同一个助手入口管理。适配器会在每次模型请求前读取已启用的内容；开发者不必把记忆内容手工拼进每条消息，也不必为个人偏好额外注册动作。

## 存储与隐私边界

- 初始化时，Pling 会先尝试访问、写入、读取和删除一条临时 `localStorage` 项。浏览器不允许使用时，个人设置会显示不可用，不会假装保存成功。保存状态固定显示在设置区域上方，不再需要滚动寻找保存按钮。
- 记忆最多 2,000 个字符；最多保存 8 个 Skill，每个名称最多 80 个字符，说明最多 2,000 个字符。
- 默认键是 `pling:assistant-preferences:v1`。多账号共用一台浏览器时，应像上例一样使用账号隔离键；退出账号时也要按产品策略清理对应数据。
- 数据只在当前浏览器、当前站点，不会自动跨设备同步。网页脚本和浏览器扩展可能读取同源存储；启用后，相关文本会随模型请求发送到应用配置的模型服务。
- 不要保存密码、API key、支付信息或其他不应进入模型上下文的秘密。记忆关掉后，内容仍保存在本机，但不会加入请求；用户可以在设置中修改或删除。

记忆与 Skill 是模型上下文，不是授权凭证。用户最新的明确要求优先；应用的动作声明、权限和确认规则仍是最终边界。

## 本地运行与核对

```bash
pnpm dev:examples
```

然后打开 [Vue 3 在线案例](/demos/assistant-memory-skills-vue3/?lang=zh)。若本地服务已启动，也可访问 `http://127.0.0.1:5191/demos/assistant-memory-skills-vue3/?lang=zh`。完整源代码与逐步接入说明见[案例源码](/zh/examples/assistant-memory-skills-vue3)。

核对时应看到：刷新后个人设置仍在本机；聊天记录不会因此恢复；禁用某项后它不再进入下一次模型请求；工单记录和回复草稿仍按页面声明工作。
