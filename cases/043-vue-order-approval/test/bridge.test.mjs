import { WebSocket } from "ws";
import { afterEach, describe, expect, it } from "vitest";
import { BRIDGE_PROTOCOL, SurfaceBridge } from "../lib/bridge.mjs";

const ORIGIN = "http://localhost:5282";
const TOKEN = "pling-demo-local";

let active = null;

afterEach(async () => {
  active?.page?.close();
  await active?.bridge?.stop();
  active = null;
});

async function startBridge(options = {}) {
  const bridge = new SurfaceBridge({
    port: 0,
    appUrl: `${ORIGIN}/demo/`,
    requestTimeoutMs: 1_000,
    ...options,
  });
  const address = await bridge.start();
  return { bridge, url: address.url };
}

async function openPage(url, { origin = ORIGIN, token = TOKEN } = {}) {
  const wsUrl = new URL(url);
  if (token) wsUrl.searchParams.set("token", token);
  const socket = new WebSocket(wsUrl, { origin });
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  socket.send(JSON.stringify({ type: "hello", protocol: BRIDGE_PROTOCOL, app: "test-page" }));
  const ack = await nextMessage(socket);
  expect(ack).toMatchObject({ type: "hello_ack", protocol: BRIDGE_PROTOCOL });
  return socket;
}

function nextMessage(socket, timeoutMs = 1_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("等待 WebSocket 消息超时"));
    }, timeoutMs);
    const onMessage = (raw) => {
      cleanup();
      resolve(JSON.parse(raw.toString()));
    };
    const onClose = (code) => {
      cleanup();
      reject(new Error(`WebSocket 提前关闭：${code}`));
    };
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("message", onMessage);
      socket.off("close", onClose);
    };
    socket.on("message", onMessage);
    socket.on("close", onClose);
  });
}

function waitClose(socket, timeoutMs = 1_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("等待 WebSocket 关闭超时")), timeoutMs);
    socket.on("error", () => {});
    socket.once("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

async function waitFor(read, timeoutMs = 1_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("等待条件超时");
}

describe("043 loopback bridge", () => {
  it("校验 Origin 与 token，错误连接在握手后立即关闭", async () => {
    const { bridge, url } = await startBridge();
    active = { bridge };

    const badOrigin = new WebSocket(`${url}?token=${TOKEN}`, { origin: "https://evil.example" });
    expect(await waitClose(badOrigin)).toBe(1008);

    const badToken = new WebSocket(`${url}?token=wrong`, { origin: ORIGIN });
    expect(await waitClose(badToken)).toBe(1008);
  });

  it("describe 原样转发到页面客户端", async () => {
    const { bridge, url } = await startBridge();
    const page = await openPage(url);
    active = { bridge, page };

    const pending = bridge.describe();
    const request = await nextMessage(page);
    expect(request).toMatchObject({
      type: "request",
      request: { method: "describe" },
      agent: { id: "pling-local-mcp", sessionId: expect.any(String) },
    });

    page.send(
      JSON.stringify({
        type: "response",
        requestId: request.requestId,
        response: {
          protocol: "pling.surface/0.1",
          id: request.requestId,
          ok: true,
          result: { protocol: "pling.surface/0.1", capabilities: [{ id: "search_query" }], context: { records: [] } },
        },
      }),
    );

    await expect(pending).resolves.toMatchObject({ capabilities: [{ id: "search_query" }] });
  });

  it("审批 pending 只回传 wire 信息，不转发 token", async () => {
    const { bridge, url } = await startBridge();
    const page = await openPage(url);
    active = { bridge, page };

    const invocation = bridge.invoke("approve@order", { record: "SO-1001" });
    const request = await nextMessage(page);
    page.send(
      JSON.stringify({
        type: "approval_pending",
        requestId: request.requestId,
        approval: {
          description: "审批通过订单 SO-1001",
          args: { record: "SO-1001" },
          kind: "write",
          approval: "ask",
          expiresAt: Date.now() + 60_000,
          token: "apr_must_not_leak",
          receiptToken: "apr_must_not_leak",
        },
      }),
    );

    const pending = await invocation;
    expect(JSON.stringify(pending)).not.toContain("apr_must_not_leak");
    expect(JSON.stringify(bridge.status(request.requestId))).not.toContain("apr_must_not_leak");
  });

  it("审批分两阶段：invoke 先返回 pending，页面最终响应后 status 才是 done", async () => {
    const { bridge, url } = await startBridge();
    const page = await openPage(url);
    active = { bridge, page };

    const invocation = bridge.invoke("approve@order", { record: "SO-1001" });
    const request = await nextMessage(page);
    expect(request).toMatchObject({ type: "request", request: { method: "invoke", capability: "approve@order" } });

    page.send(
      JSON.stringify({
        type: "approval_pending",
        requestId: request.requestId,
        approval: {
          description: "审批通过订单 SO-1001",
          args: { record: "SO-1001" },
          kind: "write",
          approval: "ask",
          expiresAt: Date.now() + 60_000,
        },
      }),
    );

    const pending = await invocation;
    expect(pending).toMatchObject({
      state: "pending_approval",
      requestId: request.requestId,
      approval: {
        description: "审批通过订单 SO-1001",
        args: { record: "SO-1001" },
        canApproveFromAgent: false,
      },
    });
    expect(bridge.status(request.requestId)).toMatchObject({ state: "pending_approval" });

    page.send(
      JSON.stringify({
        type: "response",
        requestId: request.requestId,
        response: { protocol: "pling.surface/0.1", id: request.requestId, ok: true, result: { result: { ok: true } } },
      }),
    );

    const done = await waitFor(() => (bridge.status(request.requestId).state === "done" ? bridge.status(request.requestId) : null));
    expect(done).toMatchObject({ response: { ok: true, result: { result: { ok: true } } } });
  });

  it("页面断开时，未完成请求得到明确的 PAGE_DISCONNECTED", async () => {
    const { bridge, url } = await startBridge();
    const page = await openPage(url);
    active = { bridge, page };

    const invocation = bridge.invoke("approve@order", { record: "SO-1001" });
    await nextMessage(page);
    page.close();

    await expect(invocation).resolves.toMatchObject({
      state: "done",
      response: { ok: false, error: { code: "PAGE_DISCONNECTED" } },
    });
  });
});
