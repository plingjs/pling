import { describe, expect, it, vi } from "vitest";
import { createDelegationClient, toSurfaceSession } from "../demo/delegation/client";

describe("050 · 浏览器侧凭证客户端", () => {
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

  it("只把白名单字段交给撤销事件回调，并管理连接状态", () => {
    const instances = [];
    class FakeEventSource extends EventTarget {
      constructor(url, init) {
        super();
        this.url = url;
        this.init = init;
        this.closed = false;
        this.onopen = null;
        this.onerror = null;
        instances.push(this);
      }

      close() {
        this.closed = true;
      }

      emit(name, value) {
        this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(value) }));
      }
    }

    const received = [];
    const states = [];
    const client = createDelegationClient({ eventSource: FakeEventSource });
    const connection = client.openEvents((event) => received.push(event), (state) => states.push(state));
    const source = instances[0];
    expect(source.url).toBe("/delegation/events");
    expect(source.init).toEqual({ withCredentials: true });

    source.onopen?.();
    source.emit("credential_revoked", {
      type: "credential_revoked",
      reason: "revoked",
      at: 123,
      credentialId: "dcr_1",
      delegationId: "del_1",
      sessionId: "ses_1",
      userId: "u1",
      agentId: "codex",
      token: "plg_dlg_should_not_escape",
    });

    expect(received).toEqual([
      {
        type: "credential_revoked",
        reason: "revoked",
        at: 123,
        credentialId: "dcr_1",
        delegationId: "del_1",
        sessionId: "ses_1",
        userId: "u1",
        agentId: "codex",
      },
    ]);
    expect(JSON.stringify(received)).not.toContain("plg_dlg_");
    expect(states).toEqual(["connecting", "open"]);

    connection.close();
    expect(source.closed).toBe(true);
    expect(states).toContain("closed");
  });
});
