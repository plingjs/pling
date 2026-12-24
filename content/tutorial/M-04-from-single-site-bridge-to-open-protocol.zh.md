---
id: M-04
title: "连接外部 Agent"
locale: zh
source_locale: en
translation_status: reviewed
status: reviewed
---

# 连接外部 Agent

如果页面内的助手已满足需求，直接使用 Pling 适配器即可。外部 Agent 可使用 Agent Surface 访问已打开页面允许的动作，无需第二套执行引擎。

## 使用现有实现接入

1. 使用页面的 Vue、React 或原生 JS 适配器声明动作，保留应用的业务校验。
2. 用现有注册表与执行器创建 Surface，将暴露范围限制为必要的能力。
3. 由后端验证用户并创建有范围的页面会话，配置 Surface 网关，通过 WebSocket 接入页面，通过 MCP 接入外部 Agent。
4. 从只读能力开始，检查 `describe` 是否省略范围外动作、`invoke` 是否拒绝这些动作。开放写操作前，验证确认、后端授权、执行结果和撤销。

网关是需要应用自行配置和运行的参考服务。Surface 不是对已有不限范围浏览器控制权限的客户端提供的安全沙箱。业务操作能否执行仍由后端决定。

## 继续阅读

- [Agent Surface 指南](/zh/surface/)
- [Describe 与 invoke](/zh/surface/surface-basics-describe-and-invoke)
- [Surface API 参考](/zh/reference/surface-protocol)
- [可运行的外部 Agent 示例](/zh/examples/external-agent-surface)
