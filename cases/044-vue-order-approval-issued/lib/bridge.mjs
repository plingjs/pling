import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

export const BRIDGE_PROTOCOL = "pling.bridge/0.1";
const DEFAULT_APP_URL = "http://localhost:5200/demo/";

export class BridgeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BridgeError";
    this.code = code;
  }
}

/**
 * 页面与 MCP 之间的 loopback 桥。
 *
 * 它只转发 Surface 的 describe / invoke，不理解 DOM，也不替页面做批准决定。
 * 审批是两阶段的：页面先报 approval_pending，MCP 客户端拿到 pending 后等待用户在页面确认，
 * 再用 status 查询最终结果。
 */
export class SurfaceBridge {
  constructor(options = {}) {
    this.host = options.host ?? "127.0.0.1";
    this.port = options.port ?? 5201;
    this.token = options.token ?? "pling-demo-local";
    this.appUrl = options.appUrl ?? DEFAULT_APP_URL;
    this.agentId = options.agentId ?? "pling-local-mcp";
    this.sessionId = options.sessionId ?? `mcp_${randomUUID()}`;
    this.allowedOrigins = new Set(options.allowedOrigins ?? defaultOrigins(this.appUrl));
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000;
    this.completedTtlMs = options.completedTtlMs ?? 10 * 60_000;
    this.wss = null;
    this.page = null;
    this.entries = new Map();
    this.connectionWaiters = new Set();
  }

  async start() {
    if (this.wss) return this.address();
    this.wss = new WebSocketServer({
      host: this.host,
      port: this.port,
      maxPayload: 256 * 1024,
    });
    this.wss.on("connection", (socket, request) => this.#onConnection(socket, request));
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        this.wss?.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        this.wss?.off("error", onError);
        resolve();
      };
      this.wss.once("error", onError);
      this.wss.once("listening", onListening);
    });
    return this.address();
  }

  address() {
    const address = this.wss?.address();
    const port = typeof address === "object" && address ? address.port : this.port;
    return { host: this.host, port, url: `ws://${this.host}:${port}/surface` };
  }

  get connected() {
    return Boolean(this.page);
  }

  async stop() {
    for (const entry of this.entries.values()) this.#settle(entry, this.#failure(entry, "BRIDGE_CLOSED", "MCP 桥已关闭"));
    this.entries.clear();
    this.page?.socket.close(1001, "bridge stopped");
    this.page = null;
    if (!this.wss) return;
    await new Promise((resolve) => this.wss.close(() => resolve()));
    this.wss = null;
  }

  async waitForPage(timeoutMs = 3_000) {
    if (this.page) return;
    await new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        this.connectionWaiters.delete(done);
        resolve();
      };
      const timer = setTimeout(() => {
        this.connectionWaiters.delete(done);
        reject(new BridgeError("PAGE_NOT_CONNECTED", "业务页面尚未连接 MCP 桥。请先打开业务页面，再重试。"));
      }, timeoutMs);
      this.connectionWaiters.add(done);
    });
  }

  async describe() {
    await this.waitForPage();
    const entry = this.#createEntry("describe");
    this.#send(entry, requestId => ({
      type: "request",
      requestId,
      request: { protocol: "pling.surface/0.1", id: requestId, method: "describe" },
    }));
    const event = await this.#waitFirst(entry);
    const response = event.response;
    if (!response?.ok) {
      throw new BridgeError(response?.error?.code ?? "INTERNAL_ERROR", response?.error?.message ?? "页面没有返回 describe 结果");
    }
    return response.result;
  }

  async invoke(capability, input = {}) {
    await this.waitForPage();
    if (typeof capability !== "string" || !capability.trim()) {
      throw new BridgeError("INVALID_REQUEST", "capability 必须是非空字符串");
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new BridgeError("INVALID_REQUEST", "input 必须是对象");
    }
    const entry = this.#createEntry("invoke", capability);
    this.#send(entry, requestId => ({
      type: "request",
      requestId,
      request: {
        protocol: "pling.surface/0.1",
        id: requestId,
        method: "invoke",
        capability,
        input,
      },
    }));
    return this.#waitFirst(entry);
  }

  status(requestId) {
    const entry = this.entries.get(String(requestId ?? ""));
    if (!entry) {
      return { state: "not_found", requestId: String(requestId ?? ""), message: "没有找到这个请求；可能已过期，或桥重启过。" };
    }
    if (entry.response) return this.#done(entry);
    if (entry.approval) {
      return {
        state: "pending_approval",
        requestId: entry.requestId,
        capability: entry.capability,
        approval: this.#approvalView(entry),
      };
    }
    return { state: "waiting", requestId: entry.requestId, capability: entry.capability, message: "页面正在处理。" };
  }

  #onConnection(socket, request) {
    const origin = request.headers.origin;
    if (!origin || !this.allowedOrigins.has(origin)) {
      socket.close(1008, "origin not allowed");
      return;
    }
    let url;
    try {
      url = new URL(request.url ?? "/", `http://${request.headers.host ?? this.host}`);
    } catch {
      socket.close(1008, "bad url");
      return;
    }
    if (url.pathname !== "/surface" || url.searchParams.get("token") !== this.token) {
      socket.close(1008, "token not allowed");
      return;
    }

    socket.on("message", (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        socket.close(1003, "invalid json");
        return;
      }
      this.#onMessage(socket, message);
    });
    socket.on("close", () => this.#onPageClosed(socket));
    socket.on("error", () => {});
  }

  #onMessage(socket, message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "hello") {
      if (message.protocol !== BRIDGE_PROTOCOL) {
        socket.close(1002, "protocol mismatch");
        return;
      }
      if (this.page?.socket && this.page.socket !== socket) {
        this.page.socket.close(1012, "replaced by a newer page connection");
        this.#failInflight("PAGE_REPLACED", "业务页面已重新连接；旧页面上的请求已中止，请在当前页面重新发起。");
      }
      this.page = { socket, app: typeof message.app === "string" ? message.app : "unknown" };
      socket.send(JSON.stringify({ type: "hello_ack", protocol: BRIDGE_PROTOCOL }));
      for (const waiter of [...this.connectionWaiters]) waiter();
      return;
    }
    if (!this.page || this.page.socket !== socket) return;

    if (message.type === "approval_pending" && typeof message.requestId === "string") {
      const entry = this.entries.get(message.requestId);
      if (!entry || entry.response) return;
      entry.approval = {
        description: String(message.approval?.description ?? entry.capability ?? "外部操作需要确认"),
        args: message.approval?.args && typeof message.approval.args === "object" ? message.approval.args : {},
        kind: String(message.approval?.kind ?? "write"),
        flow: Array.isArray(message.approval?.flow?.steps)
          ? { steps: message.approval.flow.steps.map(String) }
          : null,
        expiresAt: Number(message.approval?.expiresAt) || Date.now() + 120_000,
      };
      entry.state = "pending_approval";
      this.#settle(entry, {
        state: "pending_approval",
        requestId: entry.requestId,
        capability: entry.capability,
        approval: this.#approvalView(entry),
      });
      return;
    }

    if (message.type === "response" && typeof message.requestId === "string") {
      const entry = this.entries.get(message.requestId);
      if (!entry) return;
      entry.response = message.response;
      entry.state = "done";
      this.#settle(entry, this.#done(entry));
    }
  }

  #onPageClosed(socket) {
    if (this.page?.socket !== socket) return;
    this.page = null;
    this.#failInflight("PAGE_DISCONNECTED", "业务页面已断开；重新打开页面后请重新发起调用。");
  }

  #createEntry(kind, capability) {
    const requestId = `pling_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
    const entry = {
      requestId,
      kind,
      capability,
      state: "inflight",
      approval: null,
      response: null,
      first: null,
      createdAt: Date.now(),
    };
    this.entries.set(requestId, entry);
    this.#trimEntries();
    return entry;
  }

  #send(entry, build) {
    const socket = this.page?.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new BridgeError("PAGE_NOT_CONNECTED", "业务页面已断开，请重新打开页面。");
    }
    socket.send(
      JSON.stringify({
        ...build(entry.requestId),
        // 让页面把首次调用绑定到具体 Agent 会话；这里不是生产身份认证，
        // 但它是 receipt 绑定的一部分，后续可替换为经过验证的委托凭证。
        agent: { id: this.agentId, sessionId: this.sessionId },
      }),
    );
  }

  #waitFirst(entry) {
    if (entry.firstResolved) return Promise.resolve(entry.firstValue);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        entry.first = null;
        entry.response = this.#failure(entry, "BRIDGE_TIMEOUT", "等待业务页面响应超时。");
        entry.state = "done";
        reject(new BridgeError("BRIDGE_TIMEOUT", entry.response.error.message));
      }, this.requestTimeoutMs);
      entry.first = {
        resolve: (value) => {
          clearTimeout(timer);
          entry.first = null;
          entry.firstResolved = true;
          entry.firstValue = value;
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          entry.first = null;
          reject(error);
        },
      };
    });
  }

  #settle(entry, value) {
    entry.first?.resolve(value);
  }

  #approvalView(entry) {
    const url = new URL(this.appUrl);
    url.searchParams.set("approval", entry.requestId);
    return {
      approvalId: entry.requestId,
      requestId: entry.requestId,
      capability: entry.capability,
      description: entry.approval?.description ?? "操作需要确认",
      args: entry.approval?.args ?? {},
      kind: entry.approval?.kind ?? "write",
      ...(entry.approval?.flow ? { flow: entry.approval.flow } : {}),
      expiresAt: entry.approval?.expiresAt ?? Date.now() + 120_000,
      reviewUrl: url.toString(),
      canApproveFromAgent: false,
    };
  }

  #done(entry) {
    return {
      state: "done",
      requestId: entry.requestId,
      capability: entry.capability,
      response: entry.response,
      ...(entry.approval ? { approval: this.#approvalView(entry) } : {}),
    };
  }

  #failure(entry, code, message) {
    return {
      protocol: "pling.surface/0.1",
      id: entry.requestId,
      ok: false,
      error: { code, message },
    };
  }

  #failInflight(code, message) {
    for (const entry of this.entries.values()) {
      if (entry.response) continue;
      entry.response = this.#failure(entry, code, message);
      entry.state = "done";
      this.#settle(entry, this.#done(entry));
    }
  }

  #trimEntries() {
    const cutoff = Date.now() - this.completedTtlMs;
    for (const [id, entry] of this.entries) {
      if (entry.response && entry.createdAt < cutoff) this.entries.delete(id);
    }
    while (this.entries.size > 100) {
      const oldest = this.entries.keys().next().value;
      if (!oldest) break;
      this.entries.delete(oldest);
    }
  }
}

function defaultOrigins(appUrl) {
  const origin = new URL(appUrl).origin;
  const origins = new Set([origin]);
  if (origin.includes("localhost")) origins.add(origin.replace("localhost", "127.0.0.1"));
  if (origin.includes("127.0.0.1")) origins.add(origin.replace("127.0.0.1", "localhost"));
  return [...origins];
}
