import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const DEFAULT_COOKIE_NAME = "pling_demo_user";

function base64url(value) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sign(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function parseCookies(raw) {
  const cookies = new Map();
  for (const part of String(raw ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    cookies.set(part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim()));
  }
  return cookies;
}

function sameSignature(left, right) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * 共享密钥签名的无状态用户会话。
 *
 * 本地参考实现用同一份 secret 让两个实例认出同一 Cookie；生产环境应替换成真实
 * 登录态 / SSO / session service，而不是照抄这个 demo 用户。
 */
export function createSignedSessionCookie(options = {}) {
  const secret = options.secret;
  if (typeof secret !== "string" || secret.length < 16) {
    throw new Error("session secret 至少需要 16 个字符");
  }
  const now = options.now ?? (() => Date.now());
  const ttlMs = options.ttlMs ?? 8 * 60 * 60_000;
  const cookieName = options.cookieName ?? DEFAULT_COOKIE_NAME;
  const secure = options.secure ?? false;

  const issue = (res) => {
    const session = {
      userId: `demo_user_${randomUUID().slice(0, 8)}`,
      expiresAt: now() + ttlMs,
    };
    const payload = base64url(JSON.stringify({ sub: session.userId, exp: session.expiresAt }));
    const value = `${payload}.${sign(payload, secret)}`;
    res.setHeader("set-cookie", [
      `${cookieName}=${encodeURIComponent(value)}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      `Max-Age=${Math.floor(ttlMs / 1000)}`,
      ...(secure ? ["Secure"] : []),
    ].join("; "));
    return session;
  };

  const read = (cookieHeader) => {
    const raw = parseCookies(cookieHeader).get(cookieName);
    if (!raw) return null;
    const [payload, signature, extra] = raw.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    if (!sameSignature(signature, sign(payload, secret))) return null;
    try {
      const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      if (typeof value?.sub !== "string" || !value.sub || !Number.isFinite(value.exp)) return null;
      if (value.exp <= now()) return null;
      return { userId: value.sub, expiresAt: value.exp };
    } catch {
      return null;
    }
  };

  const ensure = (req, res) => read(req.headers.cookie) ?? issue(res);

  return { read, ensure, issue, cookieName };
}
