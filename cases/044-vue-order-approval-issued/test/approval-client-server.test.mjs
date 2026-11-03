import { afterEach, describe, expect, it } from "vitest";
import { createApprovalReceiptClient } from "../demo/surface/approval-receipt.ts";
import { listenApprovalServer } from "../lib/approval-server.mjs";

let active = null;

afterEach(async () => {
  await active?.close();
  active = null;
});

function cookieFetch() {
  const jar = new Map();
  return async (input, init = {}) => {
    const headers = new Headers(init.headers);
    if (jar.size) headers.set("cookie", [...jar].map(([key, value]) => `${key}=${value}`).join("; "));
    const response = await fetch(String(input), { ...init, headers });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0];
      const index = pair.indexOf("=");
      jar.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  };
}

function request() {
  return {
    id: "approve@order:SO-1001",
    kind: "write",
    approval: "ask",
    description: "审批通过订单 SO-1001",
    args: { record: "SO-1001" },
    requestedAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    requestId: "pling_integration_1",
    capability: "approve@order",
    record: "SO-1001",
    agentId: "codex",
    sessionId: "session_integration_1",
    wireArgs: { record: "SO-1001" },
  };
}

describe("044 receipt 客户端与真实后端", () => {
  it("prepare 由后端签发 challenge；authorize 完成 grant/consume，且同一操作只放行一次", async () => {
    active = await listenApprovalServer();
    const client = createApprovalReceiptClient({
      baseUrl: `${active.url}/approval`,
      fetch: cookieFetch(),
    });

    const operation = request();
    const view = await client.prepare(operation);
    expect(view.challengeId).toMatch(/^apc_/);
    expect(view).not.toHaveProperty("challengeToken");

    await expect(client.authorize(operation)).resolves.toBe(true);
    await expect(client.authorize(operation)).rejects.toMatchObject({ code: "APPROVAL_ALREADY_USED" });
  });
});
