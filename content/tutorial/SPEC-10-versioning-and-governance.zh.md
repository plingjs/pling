---
id: SPEC-10
title: "线上版本兼容性"
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# 线上版本兼容性

Pling 当前实现的线上版本标识是 `pling.surface/0.1`。本页介绍已经实现的版本检查，不定义未来版本的策略。

## 版本检查

`surface.handle()` 将请求的协议值与 `SURFACE_PROTOCOL` 比较。不支持的值返回 `ok: false` 和 `PROTOCOL_VERSION_UNSUPPORTED`，而不是执行请求。包版本不能用于推断其他线上版本的支持情况。

## 升级前检查兼容性

验证已安装的软件包、应用能力的 ID 与输入、会话范围、确认行为及返回的错误。参考 [Surface API 参考](/zh/reference/surface-protocol)与[升级指南](/zh/operations/upgrade-pling-safely)。既要测试成功调用，也要测试被拒绝的调用；客户端不能把失败当成成功。
