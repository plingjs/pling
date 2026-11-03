import { describe, expect, it, vi } from "vitest";
import { createDelegationClient, toSurfaceSession } from "../demo/delegation/client";

describe("049 · 浏览器侧凭证客户端", () => {
  it("并发 ensureSession 只创建一个用户会话", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, userId: "u1", expiresAt: Date.now() + 60_000 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = createDelegationClient({ fetch: fetchMock });
    const [first, second] = await Promise.all([client.ensureSession(), client.ensureSession()]);

    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("只把后端安全视图映射为 SurfaceSession", () => {
    const credential = {
      credentialId: "dcr_1",
      delegationId: "del_1",
      sessionId: "ses_1",
      agentId: "codex",
      userId: "u1",
      scope: ["search_tickets"],
      issuedAt: 1,
      expiresAt: 2,
      token: "plg_dlg_secret",
    };
    const session = toSurfaceSession(credential);

    expect(session).toEqual({
      agentId: "codex",
      sessionId: "ses_1",
      userId: "u1",
      expiresAt: 2,
      scope: ["search_tickets"],
      delegationId: "del_1",
    });
    expect(JSON.stringify(session)).not.toContain("plg_dlg_");
  });
});
