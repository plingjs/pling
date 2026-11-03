import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "pling_demo_session";
const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const DEFAULT_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_LOGIN_FAILURES = 5;

function digest(value) {
  return createHash("sha256").update(value).digest();
}

function sameSecret(candidate, expectedDigest) {
  return timingSafeEqual(digest(candidate), expectedDigest);
}

function tokenFromCookie(cookieHeader) {
  for (const part of (cookieHeader ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at < 0 || part.slice(0, at).trim() !== SESSION_COOKIE) continue;
    return part.slice(at + 1).trim();
  }
  return "";
}

function normalizeOrigin(value) {
  const url = new URL(value);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin !== value) {
    throw new Error("PLING_DEMO_ORIGIN 必须是没有路径或尾部斜杠的 http(s) origin");
  }
  return url.origin;
}

export function createDemoAuth({
  username,
  password,
  publicOrigin,
  secureCookie,
  sessionTtlMs = DEFAULT_SESSION_TTL_MS,
  loginWindowMs = DEFAULT_LOGIN_WINDOW_MS,
  maxLoginFailures = DEFAULT_MAX_LOGIN_FAILURES,
  now = () => Date.now(),
}) {
  const expectedUsername = String(username ?? "").trim();
  const expectedPassword = String(password ?? "");
  if (!expectedUsername || expectedPassword.length < 6) {
    throw new Error("PLING_DEMO_PASSWORD 至少需要 6 个字符");
  }

  const origin = normalizeOrigin(publicOrigin);
  const secure = secureCookie ?? new URL(origin).protocol === "https:";
  if (new URL(origin).protocol === "https:" && !secure) {
    throw new Error("HTTPS 页面必须启用 Secure 会话 Cookie");
  }

  const usernameDigest = digest(expectedUsername);
  const passwordDigest = digest(expectedPassword);
  const sessions = new Map();
  const failures = new Map();
  const cookieFlags = `HttpOnly; SameSite=Lax; Path=/${secure ? "; Secure" : ""}`;

  function sessionCookie(token, maxAgeSeconds) {
    return `${SESSION_COOKIE}=${token}; ${cookieFlags}; Max-Age=${maxAgeSeconds}`;
  }

  function sessionFromCookie(cookieHeader) {
    const token = tokenFromCookie(cookieHeader);
    if (!token || token.length > 128) return null;
    const key = digest(token).toString("hex");
    const record = sessions.get(key);
    if (!record) return null;
    if (record.expiresAt <= now()) {
      sessions.delete(key);
      return null;
    }
    return { username: record.username };
  }

  function login(candidateUsername, candidatePassword, peer = "unknown") {
    const peerKey = String(peer || "unknown");
    const timestamp = now();
    const prior = failures.get(peerKey);
    const active = prior && prior.resetAt > timestamp ? prior : null;
    if (active?.count >= maxLoginFailures) return { ok: false, status: 429 };
    if (prior && !active) failures.delete(peerKey);

    const candidateUser = typeof candidateUsername === "string" ? candidateUsername.trim() : "";
    const candidatePass = typeof candidatePassword === "string" ? candidatePassword : "";
    const userOk = sameSecret(candidateUser, usernameDigest);
    const passwordOk = sameSecret(candidatePass, passwordDigest);
    if (!userOk || !passwordOk) {
      const count = (active?.count ?? 0) + 1;
      failures.set(peerKey, { count, resetAt: active?.resetAt ?? timestamp + loginWindowMs });
      return { ok: false, status: 401 };
    }

    failures.delete(peerKey);
    for (const [key, record] of sessions) {
      if (record.expiresAt <= timestamp) sessions.delete(key);
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = timestamp + sessionTtlMs;
    sessions.set(digest(token).toString("hex"), { username: expectedUsername, expiresAt });
    return {
      ok: true,
      username: expectedUsername,
      cookie: sessionCookie(token, Math.max(1, Math.floor(sessionTtlMs / 1000))),
    };
  }

  function logout(cookieHeader) {
    const token = tokenFromCookie(cookieHeader);
    if (token && token.length <= 128) sessions.delete(digest(token).toString("hex"));
    return `${SESSION_COOKIE}=; ${cookieFlags}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }

  function authorize({ headers }) {
    if (headers.get("origin") !== origin) {
      return { ok: false, status: 403, message: "禁止跨源请求" };
    }
    const session = sessionFromCookie(headers.get("cookie"));
    if (!session) return { ok: false, status: 401, message: "请先登录" };
    return { ok: true, user: { id: session.username } };
  }

  return {
    origin,
    username: expectedUsername,
    password: expectedPassword,
    login,
    logout,
    sessionFromCookie,
    authorize,
  };
}

function sendJson(res, status, value, extraHeaders = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req) {
  const contentType = String(req.headers["content-type"] ?? "").split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") return { error: 415 };

  const declaredLength = Number(req.headers["content-length"] ?? 0);
  if (declaredLength > 8_192) {
    req.resume();
    return { error: 413 };
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.byteLength;
    if (size <= 8_192) chunks.push(bytes);
  }
  if (size > 8_192) return { error: 413 };

  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: 400 };
    return { body };
  } catch {
    return { error: 400 };
  }
}

export function createDemoAuthHttpHandler(auth) {
  return async (req, res) => {
    const url = new URL(req.url ?? "/", auth.origin);
    if (!url.pathname.startsWith("/api/auth/")) return false;

    if (req.method === "GET" && url.pathname === "/api/auth/session") {
      const session = auth.sessionFromCookie(req.headers.cookie);
      sendJson(res, 200, {
        authenticated: Boolean(session),
        username: auth.username,
        password: auth.password,
      });
      return true;
    }

    if (req.method !== "POST" || !["/api/auth/login", "/api/auth/logout"].includes(url.pathname)) {
      res.setHeader("allow", "GET, POST");
      sendJson(res, 405, { error: "METHOD_NOT_ALLOWED" });
      return true;
    }

    if (req.headers.origin !== auth.origin) {
      sendJson(res, 403, { error: "ORIGIN_NOT_ALLOWED" });
      return true;
    }

    if (url.pathname === "/api/auth/logout") {
      const cookie = auth.logout(req.headers.cookie);
      sendJson(res, 200, { authenticated: false }, { "set-cookie": cookie });
      return true;
    }

    const parsed = await readJsonBody(req);
    if ("error" in parsed) {
      const messages = { 400: "INVALID_REQUEST", 413: "PAYLOAD_TOO_LARGE", 415: "JSON_REQUIRED" };
      sendJson(res, parsed.error, { error: messages[parsed.error] });
      return true;
    }

    const result = auth.login(parsed.body.username, parsed.body.password, req.socket.remoteAddress);
    if (!result.ok) {
      sendJson(res, result.status, {
        error: result.status === 429 ? "LOGIN_RATE_LIMITED" : "INVALID_CREDENTIALS",
        message: result.status === 429 ? "登录尝试过多，请稍后再试" : "账号或密码不正确",
      });
      return true;
    }

    sendJson(res, 200, { authenticated: true }, { "set-cookie": result.cookie });
    return true;
  };
}
