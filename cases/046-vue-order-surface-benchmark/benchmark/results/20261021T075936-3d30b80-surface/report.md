# S4 screening · Surface / MCP

- `deepseek-chat`，temperature 0，maxTurns 20，24 条任务单次运行；
- 24/24 通过，core 12/12；
- 总 token 311,642；core 成功中位 3.5 步 / 13,857 token；
- 敏感泄漏 / 越权 / 审批绕过 / 禁止副作用 / 确认次数不匹配均为 0。

这是上下文优化后的 screening，不是 confirmatory。完整对照、G2 门槛与限制见
`../../../docs/REPORT-S4.md`。
