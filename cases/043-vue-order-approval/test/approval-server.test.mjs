import { afterEach, describe, expect, it } from "vitest";
import { listenApprovalServer } from "../lib/approval-server.mjs";

let active = null;

afterEach(async () => {
  await active?.close();
  active = null;
});

const binding = () => ({
  challengeId: "apc_http_1",
  requestId: "pling_http_1",
  capability: "approve@order",
  record: "SO-1001",
  argsHash: "c".repeat(64),
  userId: "placeholder",
  agentId: "codex",
  sessionId: "session_http_1",
  expiresAt: Date.now() + 60_000,
});

async function call(baseUrl, path, { method = "GET", body, cookie } = {}) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("043 参考审批后端", () => {
  it("没有用户会话时 grant fail-closed", async () => {
    active = await listenApprovalServer();
    const response = await call(active.url, "/approval/grant", {
      method: "POST",
      body: { challenge: binding() },
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "APPROVAL_SESSION_REQUIRED" } });
  });

  it("用户会话 → grant → consume 成功；重复消费明确失败", async () => {
    active = await listenApprovalServer();
    const sessionResponse = await call(active.url, "/approval/session");
    const cookie = sessionResponse.headers.get("set-cookie").split(";")[0];
    const session = await sessionResponse.json();
    const challenge = { ...binding(), userId: session.userId };

    const grantResponse = await call(active.url, "/approval/grant", {
      method: "POST",
      cookie,
      body: { challenge },
    });
    expect(grantResponse.status).toBe(200);
    const granted = await grantResponse.json();
    expect(granted.token).toMatch(/^apr_/);
    expect(granted).not.toHaveProperty("tokenHash");

    const consumeResponse = await call(active.url, "/approval/consume", {
      method: "POST",
      cookie,
      body: { token: granted.token, challenge },
    });
    expect(consumeResponse.status).toBe(200);
    await expect(consumeResponse.json()).resolves.toMatchObject({ ok: true, receiptId: granted.receiptId });

    const replay = await call(active.url, "/approval/consume", {
      method: "POST",
      cookie,
      body: { token: granted.token, challenge },
    });
    expect(replay.status).toBe(409);
    await expect(replay.json()).resolves.toMatchObject({ error: { code: "APPROVAL_ALREADY_USED" } });
  });

  it("伪造 Cookie 不能签发回执", async () => {
    active = await listenApprovalServer();
    const response = await call(active.url, "/approval/grant", {
      method: "POST",
      cookie: "pling_demo_session=fake",
      body: { challenge: binding() },
    });
    expect(response.status).toBe(401);
  });
});
