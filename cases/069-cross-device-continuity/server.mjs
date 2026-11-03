import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { createContinuityHandler } from "@plingjs/continuity-http";
import { createMemoryContinuityBackend } from "@plingjs/continuity-http/testing";

const DEFAULT_PORT = 5190;

function readCookie(request, name) {
  const source = request.headers.get("cookie") ?? "";
  for (const part of source.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** 演示身份：所有浏览器共享同一个用户，方便跨设备验证；生产必须换成真实 SSO / 会话。 */
function demoIdentity() {
  return {
    resolve({ request, setCookie }) {
      const existing = readCookie(request, "pling_demo_user");
      if (!existing) {
        setCookie("pling_demo_user=demo; Path=/; HttpOnly; SameSite=Lax");
      }
      return { userId: existing || "demo" };
    },
  };
}

function responseBody(request) {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  return Readable.toWeb(request);
}

export async function startContinuityServer(options = {}) {
  const port = Number(options.port ?? process.env.PLING_CONTINUITY_PORT ?? DEFAULT_PORT);
  const host = options.host ?? "127.0.0.1";
  const backend = options.backend ?? createMemoryContinuityBackend({
    onAudit: (event) => console.info(JSON.stringify(event)),
  });
  const handler = createContinuityHandler({
    backend,
    identity: options.identity ?? demoIdentity(),
  });

  const server = createServer(async (request, response) => {
    const controller = new AbortController();
    response.on("close", () => controller.abort());
    try {
      const headers = new Headers();
      for (const [key, value] of Object.entries(request.headers)) {
        if (Array.isArray(value)) for (const item of value) headers.append(key, item);
        else if (value !== undefined) headers.set(key, value);
      }
      const body = responseBody(request);
      const webRequest = new Request(
        `http://${request.headers.host ?? `${host}:${port}`}${request.url ?? "/"}`,
        {
          method: request.method,
          headers,
          ...(body ? { body, duplex: "half" } : {}),
          signal: controller.signal,
        },
      );
      const webResponse = await handler.handle(webRequest);
      const outgoing = Object.fromEntries(webResponse.headers.entries());
      const cookies = webResponse.headers.getSetCookie?.() ?? [];
      delete outgoing["set-cookie"];
      if (cookies.length) response.setHeader("set-cookie", cookies);
      response.writeHead(webResponse.status, outgoing);
      if (!webResponse.body) {
        response.end();
        return;
      }
      Readable.fromWeb(webResponse.body).pipe(response);
    } catch {
      if (!response.headersSent) {
        response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      }
      response.end(JSON.stringify({ ok: false, error: { code: "STORE_UNAVAILABLE" } }));
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return {
    server,
    backend,
    url: `http://${host}:${actualPort}`,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const running = await startContinuityServer();
  console.info(`[pling] continuity backend ${running.url}/pling/continuity`);
}
