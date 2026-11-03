// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSharedDelegationStore } from "../lib/delegation-store.mjs";
import { createSharedFileDelegationEventBus } from "../lib/delegation-events.mjs";
import { listenDelegationServer } from "../lib/delegation-server.mjs";

const SECRET = "test-shared-session-secret-051";
const running = [];
const dirs = [];

afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.close().catch(() => {})));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function startPair() {
  const dir = mkdtempSync(join(tmpdir(), "pling-051-multi-"));
  dirs.push(dir);
  const files = {
    credentials: join(dir, "credentials.json"),
    events: join(dir, "events.jsonl"),
  };
  return { files, a: await startInstance(files, "A"), b: await startInstance(files, "B") };
}

async function startInstance(files, instanceId) {
  const server = await listenDelegationServer({
    port: 0,
    instanceId,
    sessionSecret: SECRET,
    store: createSharedDelegationStore({ filePath: files.credentials, ttlMs: 60_000 }),
    events: createSharedFileDelegationEventBus({ filePath: files.events, pollMs: 20 }),
  });
  running.push(server);
  return server;
}

function cookieOf(response) {
  const pair = (response.headers.get("set-cookie") ?? "").split(";")[0];
  if (!pair) throw new Error("response did not set a session cookie");
  return pair;
}

async function session(server, cookie) {
  const response = await fetch(`${server.url}/delegation/session`, {
    headers: cookie ? { cookie } : {},
  });
  const setCookie = response.headers.get("set-cookie");
  return { cookie: setCookie ? cookieOf(response) : cookie, body: await response.json() };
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
        let event = "message";
        const data = [];
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          if (line.startsWith("data:")) data.push(line.slice(5).trim());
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

describe("051 · 双实例共享凭证", () => {
  it("A 签发、B 认出同一签名会话并调用；A 撤销通过跨实例 SSE 通知 B", async () => {
    const { a, b } = await startPair();
    const first = await session(a);
    const second = await session(b, first.cookie);

    expect(first.body.instance).toBe("A");
    expect(second.body.instance).toBe("B");
    expect(second.body.userId).toBe(first.body.userId);

    const credential = await issue(a, first.cookie);
    const viaB = await fetch(`${b.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${credential.token}` },
    });
    expect(viaB.status).toBe(200);
    expect((await viaB.json()).credential.sessionId).toBe(credential.sessionId);

    const stream = await openSse(b, first.cookie);
    try {
      const revoked = await fetch(`${a.url}/delegation/revoke`, {
        method: "POST",
        headers: { cookie: first.cookie, authorization: `Bearer ${credential.token}` },
      });
      expect(revoked.status).toBe(200);

      const message = await stream.nextEvent();
      expect(message.event).toBe("credential_revoked");
      expect(message.data).not.toContain(credential.token);
      expect(JSON.parse(message.data)).toMatchObject({
        reason: "revoked",
        credentialId: credential.credentialId,
        userId: credential.userId,
      });

      const after = await fetch(`${b.url}/delegation/introspect`, {
        method: "POST",
        headers: { authorization: `Bearer ${credential.token}` },
      });
      expect(after.status).toBe(409);
      expect((await after.json()).error.code).toBe("DELEGATION_REVOKED");
    } finally {
      await stream.close();
    }
  });

  it("B 可以用 A 签发的 Cookie 轮换，旧 token 在 A 立即失效", async () => {
    const { a, b } = await startPair();
    const first = await session(a);
    const credential = await issue(a, first.cookie);

    const rotatedResponse = await fetch(`${b.url}/delegation/refresh`, {
      method: "POST",
      headers: { cookie: first.cookie, authorization: `Bearer ${credential.token}` },
    });
    expect(rotatedResponse.status).toBe(200);
    const rotated = (await rotatedResponse.json()).credential;
    expect(rotated.sessionId).toBe(credential.sessionId);

    const old = await fetch(`${a.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${credential.token}` },
    });
    expect(old.status).toBe(409);
    expect((await old.json()).error.code).toBe("DELEGATION_REVOKED");
  });

  it("实例进程重启后，有效凭证与撤销状态都能从共享存储恢复", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pling-051-restart-"));
    dirs.push(dir);
    const files = {
      credentials: join(dir, "credentials.json"),
      events: join(dir, "events.jsonl"),
    };

    const first = await startInstance(files, "A");
    const sessionResult = await session(first);
    const credential = await issue(first, sessionResult.cookie);
    await first.close();

    const restarted = await startInstance(files, "C");
    const alive = await fetch(`${restarted.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${credential.token}` },
    });
    expect(alive.status).toBe(200);

    const revoked = await fetch(`${restarted.url}/delegation/revoke`, {
      method: "POST",
      headers: { cookie: sessionResult.cookie, authorization: `Bearer ${credential.token}` },
    });
    expect(revoked.status).toBe(200);
    await restarted.close();

    const afterRestart = await startInstance(files, "D");
    const denied = await fetch(`${afterRestart.url}/delegation/introspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${credential.token}` },
    });
    expect(denied.status).toBe(409);
    expect((await denied.json()).error.code).toBe("DELEGATION_REVOKED");
  });
});
