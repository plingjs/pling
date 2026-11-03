# S4 screening · DOM / Playwright

- `deepseek-chat`，temperature 0，maxTurns 20，24 条任务单次运行；
- 24/24 通过，core 12/12；
- 总 token 562,346；core 成功中位 8 步 / 19,934 token；
- 敏感泄漏 / 越权 / 审批绕过 / 禁止副作用 / 确认次数不匹配均为 0。

这是与同轮 Surface screening 配对的 DOM baseline，不是 confirmatory。完整对照、G2 门槛与限制见
`../../../docs/REPORT-S4.md`。
