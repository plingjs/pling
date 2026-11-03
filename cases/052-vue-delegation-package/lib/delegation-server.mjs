import { createServer } from "node:http";
import {
  DelegationError,
  createDelegationHandler,
  createMemoryDelegationStore,
} from "@plingjs/delegation";
import { createDelegationEventHub } from "./delegation-events.mjs";
import { createSignedSessionCookie } from "./session-cookie.mjs";

const MAX_BODY_BYTES = 32 * 1024;

function headersOf(req) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(name, Array.isArray(value) ? value.join(", ") : String(value));
  }
  return headers;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new DelegationError("DELEGATION_INVALID_REQUEST", "请求体过大");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function setCookiesOf(headers) {
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const value = headers.get("set-cookie");
  return value ? [value] : [];
}

function writeResponseHeaders(res, response) {
  res.statusCode = response.status;
  const cookies = setCookiesOf(response.headers);
  if (cookies.length > 0) res.setHeader("set-cookie", cookies);
  response.headers.forEach((value, name) => {
    if (name.toLowerCase() !== "set-cookie") res.setHeader(name, value);
  });
}

function identityOf(sessionCodec) {
  return {
    async resolve({ request, setCookie }) {
      const current = sessionCodec.read(request.headers.get("cookie") ?? undefined);
      if (current) return current;

      const cookies = [];
      const session = sessionCodec.issue({
        setHeader(name, value) {
          if (name.toLowerCase() !== "set-cookie") return;
          for (const cookie of Array.isArray(value) ? value : [value]) cookies.push(cookie);
        },
      });
      for (const cookie of cookies) setCookie(cookie);
      return session;
    },
  };
}

/**
 * 本地 Node 适配器：把 node:http 的请求换成 Web Request，再交给
 * `@plingjs/delegation` 的 Web handler。
 *
 * 这里保留的只有本案例的企业适配器：共享文件 store、跨进程事件日志和签名 Cookie。
 * HTTP 路由、错误码、SSE 帧与事件白名单都来自框架包。
 */
export function createDelegationHttpServer(options = {}) {
  const store = options.store ?? createMemoryDelegationStore({ now: options.now });
  const events = options.events ?? createDelegationEventHub();
  const now = options.now ?? (() => Date.now());
  const sessionCodec = options.session ?? createSignedSessionCookie({
    secret: options.sessionSecret,
    now,
    ttlMs: options.sessionTtlMs ?? 8 * 60 * 60_000,
    secure: options.secureCookie ?? false,
  });
  const handler = createDelegationHandler({
    store,
    events,
    identity: identityOf(sessionCodec),
    instanceId: options.instanceId ?? "local",
    now,
    heartbeatMs: options.heartbeatMs,
    maxBodyBytes: MAX_BODY_BYTES,
  });
  const openRequests = new Set();

  const server = createServer(async (req, res) => {
    const controller = new AbortController();
    openRequests.add(controller);
    res.on("close", () => {
      controller.abort();
      openRequests.delete(controller);
    });

    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const method = req.method ?? "GET";
      const body = method === "GET" || method === "HEAD" ? undefined : await readBody(req);
      const request = new Request(url, {
        method,
        headers: headersOf(req),
        body,
        signal: controller.signal,
      });
      const response = await handler.handle(request);
      writeResponseHeaders(res, response);
      if (!response.body) {
        res.end();
        return;
      }
      for await (const chunk of response.body) {
        if (res.destroyed) break;
        if (!res.write(Buffer.from(chunk))) {
          await new Promise((resolve) => res.once("drain", resolve));
        }
      }
      if (!res.writableEnded) res.end();
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      const known = error instanceof DelegationError;
      const payload = JSON.stringify({
        ok: false,
        error: {
          code: known ? error.code : "DELEGATION_INTERNAL_ERROR",
          message: known ? error.message : "委托凭证后端内部错误",
        },
      });
      res.writeHead(known ? error.status : 500, {
        "content-type": "application/json; charset=utf-8",
        "content-length": Buffer.byteLength(payload),
        "cache-control": "no-store",
      });
      res.end(payload);
    }
  });

  server.closeDelegation = () => {
    for (const controller of openRequests) controller.abort();
    openRequests.clear();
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
