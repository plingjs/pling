# 069 · 跨设备任务连续性

同一个任务，换一台设备继续做。检查点与执行租约都在服务端裁决，不再依赖同一浏览器的
`localStorage` / `Web Locks`。

```bash
pnpm --filter @plingjs/case-069-cross-device-continuity dev
```

一条命令会同时启动：

- Vite 页面：`http://localhost:5189/demo/`
- 参考 continuity 服务：`http://127.0.0.1:5190/pling/continuity`
- 页面通过同源代理 `/pling/continuity` 访问服务

## 验证

1. 用两个浏览器，或同一浏览器的一个普通窗口 + 一个隐私窗口，打开 `http://localhost:5189/demo/`。
2. 在 A 的设备上发一个执行时间较长的任务。
3. 在 B 打开助手浮窗 →「任务」，等任务出现后点「接管」。
4. B 成为 owner；A 应立即失权、停止模型请求并显示 `notice`。
5. 也可以在 B 点「跟随」只读查看；直接输入新目标会分叉成另一条任务。

## 接线

页面侧仍然只有一处配置：

```ts
continuity: {
  scope: "remote",
  authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
  leaseTtlMs: 30_000,
  takeover: "manual",
}
```

`createHttpContinuityAuthority` 来自 `@plingjs/continuity-http`，不是业务执行器：
它只做 HTTP / SSE 与 `ContinuityAuthority` 契约之间的映射。页面仍使用自己的 registry 与
executor 执行动作。

服务端也来自正式包：

- `@plingjs/continuity-http` 的 `createContinuityHandler()`：Web 标准 `Request → Response` handler，含 JSON API 与 SSE；
- `@plingjs/continuity-http/testing` 的 `createMemoryContinuityBackend()`：用户隔离、服务端时间、原子租约、revision / lease 校验、审计与 TTL。

演示身份固定为 `demo`，方便两个浏览器共享任务；**生产必须换成真实登录会话，绝不能信任请求体里的
`userId`**。内存实现只用于测试 / 本地演示，生产应实现 `ContinuityBackend`，用 Postgres 事务或等价的原子存储替换。

教程：[`docs/TUTORIAL.md`](./docs/TUTORIAL.md)
