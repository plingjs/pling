import { describe, expect, it, vi } from "vitest";
import type { ExternalApprovalRequest } from "../demo/surface/approval";
import {
  ApprovalReceiptError,
  canonicalArgsJson,
  createApprovalReceiptClient,
  hashApprovalArgs,
} from "../demo/surface/approval-receipt";

function request(overrides: Partial<ExternalApprovalRequest> = {}): ExternalApprovalRequest {
  return {
    id: "approve@order:SO-1001",
    kind: "write",
    approval: "ask",
    description: "审批通过订单 SO-1001",
    args: { record: "SO-1001" },
    requestedAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    requestId: "pling_req_1",
    capability: "approve@order",
    record: "SO-1001",
    agentId: "codex",
    sessionId: "session_1",
    wireArgs: { record: "SO-1001" },
    ...overrides,
  };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function mockBackend() {
  const calls: Array<{ url: string; body: Record<string, unknown> | null }> = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url: href, body });
    if (href.endsWith("/approval/session")) {
      return json(200, { ok: true, userId: "user_1", expiresAt: Date.now() + 60_000 });
    }
    if (href.endsWith("/approval/challenge")) {
      expect(body.draft).toMatchObject({
        capability: "approve@order",
        record: "SO-1001",
        agentId: "codex",
        sessionId: "session_1",
      });
      expect(body.draft).not.toHaveProperty("challengeId");
      expect(body.draft).not.toHaveProperty("userId");
      return json(200, {
        ok: true,
        challengeId: "apc_server_1",
        challengeToken: "apx_server_secret",
        expiresAt: Date.now() + 60_000,
      });
    }
    if (href.endsWith("/approval/grant")) {
      expect(body).toEqual({ challengeId: "apc_server_1", challengeToken: "apx_server_secret" });
      return json(200, { ok: true, token: "apr_secret", receiptId: "rcp_1", expiresAt: Date.now() + 60_000 });
    }
    if (href.endsWith("/approval/consume")) {
      expect(body).toEqual({ token: "apr_secret", challengeId: "apc_server_1" });
      return json(200, { ok: true, receiptId: "rcp_1", challengeId: "apc_server_1", consumedAt: Date.now() });
    }
    return json(404, { ok: false, error: { code: "NOT_FOUND", message: "not found" } });
  });
  return { calls, fetchImpl };
}

describe("044 页面侧 receipt 客户端", () => {
  it("参数 hash 与键顺序无关、与值有关", async () => {
    expect(canonicalArgsJson({ b: 2, a: 1 })).toBe(canonicalArgsJson({ a: 1, b: 2 }));
    expect(await hashApprovalArgs({ a: 1, b: 2 })).toBe(await hashApprovalArgs({ b: 2, a: 1 }));
    expect(await hashApprovalArgs({ a: 1, b: 2 })).not.toBe(await hashApprovalArgs({ a: 1, b: 3 }));
  });

  it("prepare 只返回可展示视图；challenge 草稿使用 wire 参数 hash", async () => {
    const { calls, fetchImpl } = mockBackend();
    const client = createApprovalReceiptClient({ fetch: fetchImpl as typeof fetch });
    const view = await client.prepare(
      request({ args: { phone: "13800000000" }, wireArgs: { phone: "{{p:secret}}" } }),
    );

    expect(view).toEqual({ challengeId: "apc_server_1", expiresAt: expect.any(Number) });
    expect(JSON.stringify(view)).not.toContain("apx_");
    expect(calls.map((call) => call.url)).toEqual(["/approval/session", "/approval/challenge"]);
    expect(calls[1]?.body?.draft).toMatchObject({
      argsHash: await hashApprovalArgs({ phone: "{{p:secret}}" }),
    });
    expect(JSON.stringify(calls[1])).not.toContain("13800000000");
  });

  it("prepare 后 authorize 复用同一挑战：challenge → grant → consume", async () => {
    const { calls, fetchImpl } = mockBackend();
    const client = createApprovalReceiptClient({ fetch: fetchImpl as typeof fetch });
    const operation = request();

    await client.prepare(operation);
    await expect(client.authorize(operation)).resolves.toBe(true);
    expect(calls.map((call) => call.url)).toEqual([
      "/approval/session",
      "/approval/challenge",
      "/approval/grant",
      "/approval/consume",
    ]);
    expect(JSON.stringify(calls.filter((call) => !call.url.endsWith("/consume")))).not.toContain("apr_secret");
    expect(JSON.stringify(calls.slice(0, 2))).not.toContain("apx_server_secret");
  });

  it("challenge 由后端签发；页面不能自己拼 challengeId", async () => {
    const { calls, fetchImpl } = mockBackend();
    const client = createApprovalReceiptClient({ fetch: fetchImpl as typeof fetch });
    await client.authorize(request({ requestId: "pling_req_direct" }));

    const challengeCall = calls.find((call) => call.url.endsWith("/approval/challenge"));
    expect(challengeCall?.body?.draft).toMatchObject({ requestId: "pling_req_direct" });
    expect(challengeCall?.body?.draft).not.toHaveProperty("challengeId");
    expect(calls.find((call) => call.url.endsWith("/approval/grant"))?.body).toEqual({
      challengeId: "apc_server_1",
      challengeToken: "apx_server_secret",
    });
  });

  it("consume 失败时抛错，不回显 token，调用方不能放行", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith("/approval/session")) {
        return json(200, { ok: true, userId: "user_1", expiresAt: Date.now() + 60_000 });
      }
      if (href.endsWith("/approval/challenge")) {
        return json(200, {
          ok: true,
          challengeId: "apc_server_1",
          challengeToken: "apx_server_secret",
          expiresAt: Date.now() + 60_000,
        });
      }
      if (href.endsWith("/approval/grant")) {
        return json(200, { ok: true, token: "apr_secret", receiptId: "rcp_1" });
      }
      return json(409, {
        ok: false,
        error: { code: "APPROVAL_ALREADY_USED", message: "审批回执已经被消费" },
      });
    });
    const client = createApprovalReceiptClient({ fetch: fetchImpl as typeof fetch });
    const error = await client.authorize(request()).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApprovalReceiptError);
    expect(error).toMatchObject({ code: "APPROVAL_ALREADY_USED" });
    expect(String((error as Error).message)).not.toContain("apr_secret");
  });

  it("后端返回的 challenge 形状不合法时 fail-closed", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith("/approval/session")) {
        return json(200, { ok: true, userId: "user_1", expiresAt: Date.now() + 60_000 });
      }
      return json(200, { ok: true, challengeId: "page_choice", challengeToken: "plain", expiresAt: 1 });
    });
    const client = createApprovalReceiptClient({ fetch: fetchImpl as typeof fetch });
    await expect(client.prepare(request())).rejects.toMatchObject({ code: "APPROVAL_BACKEND_ERROR" });
  });
});
