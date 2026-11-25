---
id: V2-10
title: "用户记忆与自定义 Skill"
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 用户记忆与自定义 Skill

Vue 2.7 项目可以复用 Pling 的个人设置界面，不需要为记忆和 Skill 单独搭一个聊天配置页。本章通过客服工单演示：用户保存回复偏好与退款核对流程，助手读取当前工单，在原有回复框中起草内容。

<DemoPlayground id="assistant-memory-skills-vue2" />

## 创建 Vue 2.7 适配器

应用入口创建 Pling，配置用户级存储键，并安装插件：

```ts
import Vue from "vue";
import { createPling } from "@plingjs/vue2";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

Vue.use(pling.plugin);
```

本案例为了在一个 workspace 中并存 Vue 3 和 Vue 2.7，使用 `vue2` 作为 Vue 2 的依赖别名；普通 Vue 2.7 项目仍从 `vue` 导入。

业务页继续使用已有 Vue 2.7 模板。`v-record` 只公开助手起草所需的工单字段；`v-tool` 绑定真实文本框：

```html
<article v-record="{ data: ticket, label: ticket.subject }">
  <!-- 工单内容 -->
</article>

<textarea
  v-model="reply"
  v-tool="{ id: 'reply_draft', action: 'fill', desc: '填写回复草稿' }"
></textarea>
```

助手入口仍调用共享 DOM Dock：

```ts
pling.dock({ title: "客服助手", placeholder: "询问当前工单……" });
```

个人偏好归 Dock 管理，不需要在 Vue 组件里监听记忆输入、拼接系统提示或把 `localStorage` 内容复制到业务状态。

## 记忆和 Skill 的边界

记忆默认关闭，由用户自己填写；它适合表达长期偏好。启用记忆和默认开启的自动保存后，只有“记住……”开头的明确请求会写入本机，不会从普通聊天中推断或归档记忆。编辑会自动保存；清空立即生效，并提供 8 秒撤销。新建 Skill 默认按当前请求和安全页面标签中的名称或关键词做本地匹配，每轮最多选 3 条；可设为每次都使用。旧版保存的 Skill 为兼容起见仍按全局规则生效。Skill 是用户维护的纯文本流程，不是脚本或权限声明。二者都只影响模型上下文，不会新增页面动作、绕过确认，也不会改变页面本身的权限。

案例只有读取工单和填写草稿两项能力，没有发送消息或退款动作。模型即使收到相关要求，也不能通过这两项声明完成发送或退款。

## 存储、限制与隐私

Pling 会先检测当前环境能否访问、读写 `localStorage`。检测失败时设置界面会说明不可用；编辑自动保存，写入失败会明确提示。清空记忆会立即写入。默认键为 `pling:assistant-preferences:v1`；记忆最多 2,000 个字符，最多 8 个 Skill，每个名称最多 80 个字符、说明最多 2,000 个字符。记忆保存检查拒绝的请求仍会随当前对话发送给模型，不要在聊天里粘贴密钥。

同一浏览器上有多个登录账号时，使用账号标识区分 `profileStorageKey`，并根据登出流程清理相应数据。内容只保存在当前站点，不会跨设备同步；启用后会随模型请求发送给配置的模型服务。网页同源脚本和扩展可能读取它，不要保存密码、API key 或敏感资料。聊天记录不会由此功能自动保存。

## 运行案例

```bash
pnpm dev:examples
```

打开 [Vue 2.7 在线案例](/demos/assistant-memory-skills-vue2/?lang=zh)，或访问本地 `http://127.0.0.1:5191/demos/assistant-memory-skills-vue2/?lang=zh`。源码与步骤见[案例页面](/zh/examples/assistant-memory-skills-vue2)。此案例针对 Vue 2.7；更早的 Vue 2 版本可按原生 JS 路径接入 `@plingjs/vanilla`，再用页面自己的生命周期完成注册和清理。
