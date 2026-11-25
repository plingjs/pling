---
id: J-16
title: "用户记忆与自定义 Skill"
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 用户记忆与自定义 Skill

原生 JS 页面也可以给助手提供用户可编辑的长期偏好，不需要引入状态管理库或另造一套聊天界面。Pling 的 DOM Dock 已包含“个人设置”，并会在请求模型前读取已启用的记忆和 Skill。

这个案例模拟客服查看工单并起草回复：工单作为只读记录暴露，回复写入页面原有的文本框。发送消息和退款都不在案例能力范围内。

<DemoPlayground id="assistant-memory-skills-vanilla" />

## 接入页面

创建运行时，在应用配置里设置个人设置的存储键，再用原生 DOM API 声明工单、文本框和助手入口：

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

const offRecord = pling.record(ticketElement, {
  id: ticket.id,
  label: ticket.subject,
  fields: { subject: ticket.subject, plan: ticket.plan, payment: ticket.payment },
});

const offReply = pling.tool(replyElement, {
  id: "reply_draft",
  action: "fill",
  desc: "填写回复草稿",
});

const dock = pling.dock({ title: "客服助手" });
```

如果不设置 `profileStorageKey`，Pling 使用默认键。真实应用若有登录账号，建议使用稳定的用户标识作为后缀；不要把邮箱、手机号等个人信息直接写进键名。

## 用户如何使用

用户从 Dock 打开“个人设置”，启用记忆并填写偏好。修改会在短暂停止输入后自动保存，不需要再找保存按钮；清空记忆会立即生效，并短暂提供撤销。之后创建一条 Skill，写入可重复使用的业务检查步骤，再回到聊天要求助手根据当前工单起草回复。

记忆默认关闭。启用记忆和默认开启的自动保存后，用户以“记住……”开头的明确请求会保存到本机；普通对话不会被推断或归档成记忆。新建 Skill 默认按当前请求和安全页面标签中的名称或关键词匹配，每轮最多选 3 条，不会为匹配额外调用模型；也可设为每次都使用。旧版保存的 Skill 为兼容起见仍按全局规则生效。Skill 是纯文本说明，不会执行脚本或增加 Pling 动作。案例没有“发送”或“退款”动作，所以助手只能把草稿放进文本框。

## localStorage 与模型请求

Pling 会在显示个人设置前探测 `localStorage` 的访问、读写和删除能力。浏览器隐私设置阻止存储或存储空间不足时，设置不可用或保存失败会明确反馈。文本修改会在短暂防抖后自动保存；清空记忆会立即写入，8 秒内可以撤销。

数据只保存在当前浏览器的当前站点。默认记忆上限 2,000 个字符；最多 8 个 Skill，每个名称最多 80 个字符、说明最多 2,000 个字符。开启的内容会进入后续模型请求，因此会发送到应用配置的模型服务。网页脚本和扩展也可能读取同源 `localStorage`，不要在里面存放口令、模型密钥或敏感信息。记忆保存检查拒绝的请求仍会随当前对话发送给模型，不要在聊天里粘贴密钥。

若应用切换账号，必须使用账号隔离键，并按自己的登出策略清理用户数据。`localStorage` 不提供跨设备同步，也不保存对话记录。

## 运行与查看源码

```bash
pnpm dev:examples
```

打开 [原生 JS 在线案例](/demos/assistant-memory-skills-vanilla/?lang=zh)，本地地址为 `http://127.0.0.1:5191/demos/assistant-memory-skills-vanilla/?lang=zh`。完整接入说明和源码见[案例页面](/zh/examples/assistant-memory-skills-vanilla)。
