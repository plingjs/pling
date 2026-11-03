import { createServer } from "node:http";
import {
  createDelegationStore,
  DelegationError,
} from "./delegation-store.mjs";
import { createDelegationEventHub } from "./delegation-events.mjs";
import { createSignedSessionCookie } from "./session-cookie.mjs";

const MAX_BODY_BYTES = 32 * 1024;

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
  });
  res.end(payload);
}

function errorResponse(res, error) {
  if (error instanceof DelegationError) {
    return json(res, error.status, { ok: false, error: { code: error.code, message: error.message } });
  }
  return json(res, 500, {
    ok: false,
    error: { code: "DELEGATION_INTERNAL_ERROR", message: "委托凭证后端内部错误" },
  });
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new DelegationError("DELEGATION_INVALID_REQUEST", "请求体过大");
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("not an object");
    }
    return value;
  } catch {
    throw new DelegationError("DELEGATION_INVALID_REQUEST", "请求体必须是 JSON 对象");
  }
}

function bearerToken(req) {
  const raw = req.headers.authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(raw);
  if (!match?.[1]) throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
  return match[1].trim();
}

function writeSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

/**
 * 本地委托凭证参考后端。
 *
 * 这里用 demo 用户 Cookie 代表真实登录态。生产实现应把 issue / refresh / revoke 接到
 * 真实身份服务与授权记录，并将凭证哈希、会话和审计持久化到共享存储；不要照抄这里的
 * 内存 Map 与 demo 会话。
 */
export function createDelegationHttpServer(options = {}) {
  const store = options.store ?? createDelegationStore();
  const events = options.events ?? createDelegationEventHub();
  const now = options.now ?? (() => Date.now());
  const instanceId = options.instanceId ?? "local";
  const sessionCodec = options.session ?? createSignedSessionCookie({
    secret: options.sessionSecret,
    now,
    ttlMs: options.sessionTtlMs ?? 8 * 60 * 60_000,
    secure: options.secureCookie ?? false,
  });
  const openStreams = new Set();

  const ensureSession = (req, res) => sessionCodec.ensure(req, res);

  const closeStreams = () => {
    for (const close of [...openStreams]) close();
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");

      if (req.method === "GET" && url.pathname === "/delegation/health") {
        return json(res, 200, { ok: true, instance: instanceId });
      }

      if (req.method === "GET" && url.pathname === "/delegation/session") {
        const session = ensureSession(req, res);
        return json(res, 200, {
          ok: true,
          userId: session.userId,
          expiresAt: session.expiresAt,
          instance: instanceId,
        });
      }

      if (req.method === "GET" && url.pathname === "/delegation/events") {
        const session = ensureSession(req, res);
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-store, no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        });
        res.flushHeaders();
        req.setTimeout(0);
        writeSse(res, "ready", { userId: session.userId, at: now() });

        let closed = false;
        let heartbeat = null;
        let unsubscribe = () => {};
        const cleanup = () => {
          if (closed) return;
          closed = true;
          if (heartbeat) clearInterval(heartbeat);
          unsubscribe();
          openStreams.delete(cleanup);
          if (!res.writableEnded) res.end();
        };
        unsubscribe = events.subscribe(session.userId, (event) => {
          if (!writeSse(res, "credential_revoked", event)) cleanup();
        });
        heartbeat = setInterval(() => {
          if (!writeSse(res, "ping", { at: now() })) cleanup();
        }, 15_000);
        heartbeat.unref?.();
        openStreams.add(cleanup);
        req.on("close", cleanup);
        res.on("close", cleanup);
        return;
      }

      if (req.method === "POST" && url.pathname === "/delegation/issue") {
        const session = ensureSession(req, res);
        const body = await readJson(req);
        const credential = store.issue({
          userId: session.userId,
          agentId: body.agentId,
          scope: body.scope,
          ...(body.ttlMs === undefined ? {} : { ttlMs: body.ttlMs }),
        });
        return json(res, 200, { ok: true, credential });
      }

      if (req.method === "POST" && url.pathname === "/delegation/introspect") {
        const credential = store.introspect({ token: bearerToken(req) });
        return json(res, 200, { ok: true, credential });
      }

      if (req.method === "POST" && url.pathname === "/delegation/refresh") {
        const session = ensureSession(req, res);
        const token = bearerToken(req);
        const before = store.introspect({ token });
        const credential = store.refresh({ token, userId: session.userId });
        events.publish({
          type: "credential_revoked",
          reason: "rotated",
          at: now(),
          credentialId: before.credentialId,
          delegationId: before.delegationId,
          sessionId: before.sessionId,
          userId: before.userId,
          agentId: before.agentId,
          replacedBy: credential.credentialId,
        });
        return json(res, 200, { ok: true, credential });
      }

      if (req.method === "POST" && url.pathname === "/delegation/revoke") {
        const session = ensureSession(req, res);
        const credential = store.revoke({ token: bearerToken(req), userId: session.userId });
        events.publish({
          type: "credential_revoked",
          reason: "revoked",
          at: now(),
          credentialId: credential.credentialId,
          delegationId: credential.delegationId,
          sessionId: credential.sessionId,
          userId: credential.userId,
          agentId: credential.agentId,
        });
        return json(res, 200, { ok: true, credential });
      }

      return json(res, 404, {
        ok: false,
        error: { code: "DELEGATION_NOT_FOUND", message: "未知委托凭证端点" },
      });
    } catch (error) {
      return errorResponse(res, error);
    }
  });

  server.closeDelegation = () => {
    closeStreams();
    events.close();
  };

  return server;
}

export async function listenDelegationServer(options = {}) {
  const server = createDelegationHttpServer(options);
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 0;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return {
    server,
    host,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    close: () => new Promise((resolve, reject) => {
      server.closeDelegation?.();
      server.close((error) => (error ? reject(error) : resolve()));
    }),
  };
}
