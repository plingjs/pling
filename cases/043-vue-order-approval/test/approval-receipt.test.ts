import { describe, expect, it, vi } from "vitest";
import type { ExternalApprovalRequest } from "../demo/surface/approval";
import {
  ApprovalReceiptError,
  canonicalArgsJson,
  createApprovalChallenge,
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

describe("043 页面侧 receipt 客户端", () => {
  it("参数 hash 与键顺序无关、与值有关", async () => {
    expect(canonicalArgsJson({ b: 2, a: 1 })).toBe(canonicalArgsJson({ a: 1, b: 2 }));
    expect(await hashApprovalArgs({ a: 1, b: 2 })).toBe(await hashApprovalArgs({ b: 2, a: 1 }));
    expect(await hashApprovalArgs({ a: 1, b: 2 })).not.toBe(await hashApprovalArgs({ a: 1, b: 3 }));
  });

  it("审批展示与 hash 使用 wire 参数，不用 executor 还原后的真值", async () => {
    const challenge = createApprovalChallenge(
      request({ args: { phone: "13800000000" }, wireArgs: { phone: "{{p:secret}}" } }),
      "user_1",
      "d".repeat(64),
      "apc_wire",
    );
    expect(challenge.args).toEqual({ phone: "{{p:secret}}" });
  });

  it("会话 → grant → consume 后返回 true；token 只在两次请求之间短暂存在", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> | null }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url: href, body });
      if (href.endsWith("/approval/session")) {
        return json(200, { ok: true, userId: "user_1", expiresAt: Date.now() + 60_000 });
      }
      if (href.endsWith("/approval/grant")) {
        expect(body.challenge).toMatchObject({
          challengeId: "apc_test",
          requestId: "pling_req_1",
          capability: "approve@order",
          record: "SO-1001",
          userId: "user_1",
          agentId: "codex",
          sessionId: "session_1",
          canApproveFromAgent: false,
        });
        return json(200, { ok: true, token: "apr_secret", receiptId: "rcp_1", expiresAt: Date.now() + 60_000 });
      }
      if (href.endsWith("/approval/consume")) {
        expect(body.token).toBe("apr_secret");
        expect(body.challenge).not.toHaveProperty("token");
        return json(200, { ok: true, receiptId: "rcp_1", consumedAt: Date.now() });
      }
      return json(404, { ok: false, error: { code: "NOT_FOUND", message: "not found" } });
    });

    const client = createApprovalReceiptClient({
      fetch: fetchImpl as typeof fetch,
      createChallengeId: () => "apc_test",
    });
    await expect(client.authorize(request())).resolves.toBe(true);
    expect(calls.map((call) => call.url)).toEqual([
      "/approval/session",
      "/approval/grant",
      "/approval/consume",
    ]);
    expect(JSON.stringify(calls.slice(0, 2))).not.toContain("apr_secret");
  });

  it("consume 失败时抛错，不回显 token，调用方不能放行", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith("/approval/session")) return json(200, { ok: true, userId: "user_1", expiresAt: Date.now() + 60_000 });
      if (href.endsWith("/approval/grant")) return json(200, { ok: true, token: "apr_secret" });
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
});
