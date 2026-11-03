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
  const pair = (response.headers.get("set-cookie") ?? "").split(";")[0];
  if (!pair) throw new Error("response did not set a session cookie");
  return pair;
}

async function session(server) {
  const response = await fetch(`${server.url}/delegation/session`);
  return { cookie: cookieOf(response), body: await response.json() };
}

async function issue(server, cookie) {
  const response = await fetch(`${server.url}/delegation/issue`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ agentId: "codex", scope: ["search_tickets"] }),
  });
  return (await response.json()).credential;
}

async function openSse(server, cookie) {
  const controller = new AbortController();
  const response = await fetch(`${server.url}/delegation/events`, {
    headers: { cookie, accept: "text/event-stream" },
    signal: controller.signal,
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const nextEvent = async (timeoutMs = 2_000) => {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const boundary = buffer.indexOf("\n\n");
      if (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const lines = frame.split("\n");
        let event = "message";
        const data = [];
        for (const line of lines) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          if (line.startsWith("data:")) data.push(line.slice(5).trim());
          if (line.startsWith(":")) continue;
        }
        if (event === "ping" || event === "ready") continue;
        return { event, data: data.join("\n") };
      }

      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("timeout waiting for SSE event");
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout waiting for SSE event")), remaining);
      });
      try {
        const chunk = await Promise.race([reader.read(), timeout]);
        if (chunk.done) throw new Error("SSE stream closed");
        buffer += decoder.decode(chunk.value, { stream: true });
      } finally {
        clearTimeout(timer);
      }
    }
  };

  return {
    nextEvent,
    async close() {
      controller.abort();
      await reader.cancel().catch(() => {});
    },
  };
}

describe("052 · SSE 撤销广播", () => {
  it("撤销后向同用户的所有订阅者广播安全事件，不含 token", async () => {
    const server = await start();
    const { cookie } = await session(server);
    const first = await openSse(server, cookie);
    const second = await openSse(server, cookie);
    const credential = await issue(server, cookie);

    const revoked = await fetch(`${server.url}/delegation/revoke`, {
      method: "POST",
      headers: { cookie, authorization: `Bearer ${credential.token}` },
    });
    expect(revoked.status).toBe(200);

    try {
      for (const stream of [first, second]) {
        const message = await stream.nextEvent();
        expect(message.event).toBe("credential_revoked");
        expect(message.data).not.toContain(credential.token);
        expect(message.data).not.toContain("plg_dlg_");
        expect(JSON.parse(message.data)).toMatchObject({
          type: "credential_revoked",
          reason: "revoked",
          credentialId: credential.credentialId,
          delegationId: credential.delegationId,
          sessionId: credential.sessionId,
          userId: credential.userId,
          agentId: "codex",
        });
      }
    } finally {
      await first.close();
      await second.close();
    }
  });

  it("轮换广播旧凭证被替换，并给出新 credentialId", async () => {
    const server = await start();
    const { cookie } = await session(server);
    const stream = await openSse(server, cookie);
    const credential = await issue(server, cookie);

    const rotatedResponse = await fetch(`${server.url}/delegation/refresh`, {
      method: "POST",
      headers: { cookie, authorization: `Bearer ${credential.token}` },
    });
    const rotated = (await rotatedResponse.json()).credential;

    try {
      const message = await stream.nextEvent();
      expect(message.event).toBe("credential_revoked");
      expect(message.data).not.toContain(credential.token);
      expect(JSON.parse(message.data)).toMatchObject({
        reason: "rotated",
        credentialId: credential.credentialId,
        sessionId: credential.sessionId,
        replacedBy: rotated.credentialId,
      });

      const old = await fetch(`${server.url}/delegation/introspect`, {
        method: "POST",
        headers: { authorization: `Bearer ${credential.token}` },
      });
      expect(old.status).toBe(409);
      expect((await old.json()).error.code).toBe("DELEGATION_REVOKED");
    } finally {
      await stream.close();
    }
  });
});
