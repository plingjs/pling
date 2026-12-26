---
id: S-12
title: "应用中的 Surface 兼容性"
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 应用中的 Surface 兼容性

当前实现的线上版本为 `pling.surface/0.1`。包版本与线上版本相互独立；检查页面、网关和客户端实际使用的版本。

## 升级应用

- 使用现有的 `describe` 与 `invoke` 方法，不要假定未支持的方法已经存在。
- 修改应用能力时，审查其 ID、输入、效果、确认和结果。如果含义发生变化，使用不同 ID，而不是悄悄复用原 ID。
- 用即将部署的应用与客户端版本验证正常路径、被拒绝的调用、确认和撤销。

升级前请查阅 [Surface 参考](/zh/reference/surface-protocol)、[线上版本兼容性](/zh/spec/0.1/versioning-and-governance)及[安全升级指南](/zh/operations/upgrade-pling-safely)。
