/**
 * 独立的薄 Node 网关（案例 031）。
 *
 * 生产环境可以把它放进你们自己的 Node 服务 / 容器；前端仍然只请求
 * `/api/llm/v1/chat/completions`，密钥永远只在服务器进程里。
 */
import { readFileSync } from "node:fs";
import { createPlingGateway } from "@plingjs/server";
import { createDemoAuth } from "./src/demo-auth.mjs";
import { createPlingDemoServer } from "./src/demo-server.mjs";

// 读 .env.gateway（如果存在）。不用 node --env-file，保持 Node 20 也能跑。
try {
  const text = readFileSync(new URL(".env.gateway", import.meta.url), "utf8");
  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/^export\s+/, "");
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at <= 0) continue;
    const key = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
    if (!(key in process.env)) process.env[key] = value;
  }
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const port = Number(process.env.PLING_GATEWAY_PORT ?? 5192);
const host = process.env.PLING_GATEWAY_HOST?.trim() || "127.0.0.1";
const baseUrl = process.env.PLING_UPSTREAM_BASE_URL?.trim();
const username = process.env.PLING_DEMO_USERNAME?.trim() || "demo";
const password = process.env.PLING_DEMO_PASSWORD || "123456";
const publicOrigin = process.env.PLING_DEMO_ORIGIN?.trim() || "http://localhost:5191";
const requestedSecureCookie = process.env.PLING_SESSION_COOKIE_SECURE;
if (requestedSecureCookie !== undefined && !["0", "1"].includes(requestedSecureCookie)) {
  console.error("[pling-gateway] PLING_SESSION_COOKIE_SECURE 只能是 0 或 1。");
  process.exit(1);
}
const secureCookie = requestedSecureCookie === undefined
  ? new URL(publicOrigin).protocol === "https:"
  : requestedSecureCookie === "1";

if (!baseUrl) {
  console.error("[pling-gateway] 缺少 PLING_UPSTREAM_BASE_URL。复制 .env.gateway.example 为 .env.gateway 并填写。");
  process.exit(1);
}

if (password.length < 6) {
  console.error("[pling-gateway] PLING_DEMO_PASSWORD 至少需要 6 个字符。");
  process.exit(1);
}

if (process.env.NODE_ENV === "production" && (new URL(publicOrigin).protocol !== "https:" || !secureCookie)) {
  console.error("[pling-gateway] 生产环境需要 HTTPS origin 与 Secure 会话 Cookie。");
  process.exit(1);
}

if (process.env.PLING_ALLOW_ANONYMOUS === "1") {
  console.warn("[pling-gateway] PLING_ALLOW_ANONYMOUS 已忽略；案例 031 现在始终要求登录。");
}

const auth = createDemoAuth({ username, password, publicOrigin, secureCookie });

const allowedModels = (process.env.PLING_ALLOWED_MODELS ?? "")
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);

const gateway = createPlingGateway({
  upstream: {
    baseUrl,
    apiKey: process.env.PLING_UPSTREAM_API_KEY?.trim() ?? "",
  },
  ...(process.env.PLING_MODEL?.trim() ? { model: process.env.PLING_MODEL.trim() } : {}),
  ...(allowedModels.length > 0 ? { allowedModels } : {}),
  allowAnonymous: false,
  authorize: auth.authorize,
  timeoutMs: Number(process.env.PLING_TIMEOUT_MS ?? 60_000),
  maxBodyBytes: Number(process.env.PLING_MAX_BODY_BYTES ?? 1_000_000),
  onAudit(event) {
    // 只记录元数据：谁、什么模型、多久、多少字节、成功还是失败。
    // 默认不记录 prompt / 回复正文。
    console.log(JSON.stringify({ type: "pling.audit", ...event }));
  },
});

const server = createPlingDemoServer({ auth, gateway });

server.listen(port, host, () => {
  console.log(`[pling-gateway] listening on http://${host}:${port}`);
  console.log(`[pling-gateway] allowed browser origin: ${publicOrigin}`);
  console.log("[pling-gateway] demo login is required; upstream credentials remain server-side");
  console.log("[pling-gateway] browser endpoint: /api/llm/v1/chat/completions (via Vite proxy)");
});
