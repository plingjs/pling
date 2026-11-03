import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { ApprovalError, createApprovalStore } from "./approval-store.mjs";

const MAX_BODY_BYTES = 32 * 1024;
const COOKIE_NAME = "pling_demo_session";

function json(res, status, body, headers = {}) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function errorResponse(res, error) {
  if (error instanceof ApprovalError) {
    return json(res, error.status, { ok: false, error: { code: error.code, message: error.message } });
  }
  return json(res, 500, { ok: false, error: { code: "APPROVAL_INTERNAL_ERROR", message: "审批后端内部错误" } });
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new ApprovalError("APPROVAL_INVALID_REQUEST", "审批请求体过大");
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not object");
    return value;
  } catch {
    throw new ApprovalError("APPROVAL_INVALID_REQUEST", "审批请求必须是 JSON 对象");
  }
}

function parseCookies(req) {
  const raw = req.headers.cookie ?? "";
  const cookies = new Map();
  for (const part of raw.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    cookies.set(part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim()));
  }
  return cookies;
}

function cookieHeader(value, maxAgeSeconds, secure) {
  return [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/approval",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSeconds}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/**
 * 本地参考审批后端。
 *
 * 它只负责 demo 的用户会话与一次性 receipt，不理解订单业务。生产实现应把 grant/consume
 * 接到真实登录态、业务后端授权、审计与事务里，而不是照抄这里的 demo 会话。
 */
export function createApprovalHttpServer(options = {}) {
  const store = options.store ?? createApprovalStore();
  const now = options.now ?? (() => Date.now());
  const sessionTtlMs = options.sessionTtlMs ?? 8 * 60 * 60_000;
  const secureCookie = options.secureCookie ?? false;
  const sessions = new Map();

  const sessionFor = (req) => {
    const token = parseCookies(req).get(COOKIE_NAME);
    const session = token ? sessions.get(token) : null;
    if (!session || session.expiresAt <= now()) return null;
    return { token, session };
  };

  const issueSession = (res) => {
    const token = randomBytes(32).toString("base64url");
    const userId = `demo_user_${randomUUID().slice(0, 8)}`;
    const expiresAt = now() + sessionTtlMs;
    sessions.set(token, { userId, expiresAt });
    res.setHeader("set-cookie", cookieHeader(token, Math.floor(sessionTtlMs / 1000), secureCookie));
    return { userId, expiresAt };
  };

  const requireSession = (req) => {
    const found = sessionFor(req);
    if (!found) throw new ApprovalError("APPROVAL_SESSION_REQUIRED");
    return found.session;
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/approval/health") {
        return json(res, 200, { ok: true });
      }
      if (req.method === "GET" && url.pathname === "/approval/session") {
        const found = sessionFor(req);
        const session = found?.session ?? issueSession(res);
        return json(res, 200, { ok: true, userId: session.userId, expiresAt: session.expiresAt });
      }
      // 挑战由后端签发：页面只提交草稿，challengeId / challengeToken / userId / 最终
      // expiresAt 都由审批后端生成并保管。grant 与 consume 不再接受页面重新提交绑定。
      if (req.method === "POST" && url.pathname === "/approval/challenge") {
        const session = requireSession(req);
        const body = await readJson(req);
        const result = store.createChallenge({ draft: body.draft ?? body, userId: session.userId });
        if (!result || typeof result.challengeToken !== "string") {
          throw new ApprovalError("APPROVAL_INTERNAL_ERROR", "审批后端没有签发有效挑战");
        }
        return json(res, 200, { ok: true, ...result });
      }
      if (req.method === "POST" && url.pathname === "/approval/grant") {
        const session = requireSession(req);
        const body = await readJson(req);
        const result = store.grant({
          challengeId: body.challengeId,
          challengeToken: body.challengeToken,
          userId: session.userId,
        });
        return json(res, 200, { ok: true, ...result });
      }
      if (req.method === "POST" && url.pathname === "/approval/consume") {
        const session = requireSession(req);
        const body = await readJson(req);
        const result = store.consume({ token: body.token, challengeId: body.challengeId, userId: session.userId });
        return json(res, 200, { ok: true, ...result });
      }
      return json(res, 404, { ok: false, error: { code: "APPROVAL_NOT_FOUND", message: "未知审批端点" } });
    } catch (error) {
      return errorResponse(res, error);
    }
  });

  return server;
}

export async function listenApprovalServer(options = {}) {
  const server = createApprovalHttpServer(options);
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
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}
