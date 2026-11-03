import { afterEach, describe, expect, it } from "vitest";
import { listenApprovalServer } from "../lib/approval-server.mjs";

let active = null;

afterEach(async () => {
  await active?.close();
  active = null;
});

const draft = () => ({
  requestId: "pling_http_1",
  capability: "approve@order",
  record: "SO-1001",
  argsHash: "c".repeat(64),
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

describe("044 参考审批后端", () => {
  it("没有用户会话时 challenge fail-closed", async () => {
    active = await listenApprovalServer();
    const response = await call(active.url, "/approval/challenge", {
      method: "POST",
      body: { draft: draft() },
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "APPROVAL_SESSION_REQUIRED" } });
  });

  it("challenge → grant → consume 成功；重复消费明确失败", async () => {
    active = await listenApprovalServer();
    const sessionResponse = await call(active.url, "/approval/session");
    const cookie = sessionResponse.headers.get("set-cookie").split(";")[0];
    const session = await sessionResponse.json();

    const challengeResponse = await call(active.url, "/approval/challenge", {
      method: "POST",
      cookie,
      body: { draft: draft() },
    });
    expect(challengeResponse.status).toBe(200);
    const challenge = await challengeResponse.json();
    expect(challenge.challengeId).toMatch(/^apc_/);
    expect(challenge.challengeToken).toMatch(/^apx_/);
    expect(challenge).not.toHaveProperty("token");
    expect(challenge).not.toHaveProperty("binding");

    const grantResponse = await call(active.url, "/approval/grant", {
      method: "POST",
      cookie,
      body: { challengeId: challenge.challengeId, challengeToken: challenge.challengeToken },
    });
    expect(grantResponse.status).toBe(200);
    const granted = await grantResponse.json();
    expect(granted.token).toMatch(/^apr_/);
    expect(granted).not.toHaveProperty("tokenHash");

    const consumeResponse = await call(active.url, "/approval/consume", {
      method: "POST",
      cookie,
      body: { token: granted.token, challengeId: challenge.challengeId },
    });
    expect(consumeResponse.status).toBe(200);
    await expect(consumeResponse.json()).resolves.toMatchObject({
      ok: true,
      receiptId: granted.receiptId,
      challengeId: challenge.challengeId,
    });

    const replay = await call(active.url, "/approval/consume", {
      method: "POST",
      cookie,
      body: { token: granted.token, challengeId: challenge.challengeId },
    });
    expect(replay.status).toBe(409);
    await expect(replay.json()).resolves.toMatchObject({ error: { code: "APPROVAL_ALREADY_USED" } });
    expect(session.userId).toMatch(/^demo_user_/);
  });

  it("伪造 Cookie 不能签发 challenge", async () => {
    active = await listenApprovalServer();
    const response = await call(active.url, "/approval/challenge", {
      method: "POST",
      cookie: "pling_demo_session=fake",
      body: { draft: draft() },
    });
    expect(response.status).toBe(401);
  });

  it("页面拿旧式 binding 直接 grant 会被拒绝", async () => {
    active = await listenApprovalServer();
    const sessionResponse = await call(active.url, "/approval/session");
    const cookie = sessionResponse.headers.get("set-cookie").split(";")[0];
    const response = await call(active.url, "/approval/grant", {
      method: "POST",
      cookie,
      body: {
        challenge: {
          challengeId: "apc_page_forged",
          ...draft(),
          userId: "page_forged_user",
        },
      },
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "APPROVAL_INVALID_REQUEST" } });
  });
});
