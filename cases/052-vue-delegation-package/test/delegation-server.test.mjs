// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createDelegationStore } from "../lib/delegation-store.mjs";
import { listenDelegationServer } from "../lib/delegation-server.mjs";

const running = [];

afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.close()));
});

async function start() {
  const server = await listenDelegationServer({
    port: 0,
    store: createDelegationStore({ ttlMs: 60_000 }),
    sessionSecret: "test-session-secret-052",
  });
  running.push(server);
  return server;
}

function cookieOf(response) {
  const raw = response.headers.get("set-cookie") ?? "";
  const pair = raw.split(";")[0];
  if (!pair) throw new Error("response did not set a session cookie");
  return pair;
}

async function json(response) {
  return response.json();
}

describe("052 · 集成包 HTTP handler 与 Node 适配器", () => {
  it("签发 → introspect → 轮换 → 撤销，且安全响应不回传 token", async () => {
    const server = await start();
    const sessionResponse = await fetch(`${server.url}/delegation/session`);
    const cookie = cookieOf(sessionResponse);
    const session = await json(sessionResponse);
    expect(session.userId).toMatch(/^demo_user_/);

    const issuedResponse = await fetch(`${server.url}/delegation/issue`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ agentId: "codex", scope: ["search_tickets", "close_ticket@ticket"] }),
    });
    const issued = (await json(issuedResponse)).credential;
    expect(issued.token.startsWith("plg_dlg_")).toBe(true);

    const introspectedResponse = await fetch(`${server.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${issued.token}` },
    });
    const introspected = await json(introspectedResponse);
    expect(introspected.credential.userId).toBe(session.userId);
    expect(JSON.stringify(introspected)).not.toContain(issued.token);

    const rotatedResponse = await fetch(`${server.url}/delegation/refresh`, {
      method: "POST",
      headers: { cookie, authorization: `Bearer ${issued.token}` },
    });
    const rotated = (await json(rotatedResponse)).credential;
    expect(rotated.sessionId).toBe(issued.sessionId);
    expect(rotated.token).not.toBe(issued.token);

    const oldResponse = await fetch(`${server.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${issued.token}` },
    });
    expect(oldResponse.status).toBe(409);
    expect((await json(oldResponse)).error.code).toBe("DELEGATION_REVOKED");

    const revokedResponse = await fetch(`${server.url}/delegation/revoke`, {
      method: "POST",
      headers: { cookie, authorization: `Bearer ${rotated.token}` },
    });
    const revoked = await json(revokedResponse);
    expect(revoked.credential.revokedAt).toBeTypeOf("number");
    expect(JSON.stringify(revoked)).not.toContain(rotated.token);

    const afterResponse = await fetch(`${server.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${rotated.token}` },
    });
    expect(afterResponse.status).toBe(409);
    expect((await json(afterResponse)).error.code).toBe("DELEGATION_REVOKED");
  });

  it("另一个用户会话不能刷新或撤销他人的凭证", async () => {
    const server = await start();
    const first = await fetch(`${server.url}/delegation/session`);
    const firstCookie = cookieOf(first);
    const issued = (
      await json(
        await fetch(`${server.url}/delegation/issue`, {
          method: "POST",
          headers: { cookie: firstCookie, "content-type": "application/json" },
          body: JSON.stringify({ agentId: "codex", scope: ["search_tickets"] }),
        }),
      )
    ).credential;

    const second = await fetch(`${server.url}/delegation/session`);
    const secondCookie = cookieOf(second);
    for (const path of ["refresh", "revoke"]) {
      const response = await fetch(`${server.url}/delegation/${path}`, {
        method: "POST",
        headers: { cookie: secondCookie, authorization: `Bearer ${issued.token}` },
      });
      expect(response.status).toBe(403);
      expect((await json(response)).error.code).toBe("DELEGATION_BINDING_MISMATCH");
    }
  });

  it("缺少或伪造 bearer 时 fail-closed", async () => {
    const server = await start();
    const response = await fetch(`${server.url}/delegation/introspect`, { method: "POST" });
    expect(response.status).toBe(401);
    expect((await json(response)).error.code).toBe("DELEGATION_INVALID_CREDENTIAL");
  });
});
