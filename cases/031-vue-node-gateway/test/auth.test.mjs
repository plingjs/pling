// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createPlingGateway } from "@plingjs/server";
import { createDemoAuth, createDemoAuthHttpHandler } from "../src/demo-auth.mjs";

const ORIGIN = "http://localhost:5191";
const USERNAME = "test-user";
const PASSWORD = "unit-test-password-long-enough";

function makeRequest({ method = "GET", url, headers = {}, body = "", peer = "test-peer" }) {
  return {
    method,
    url,
    headers,
    socket: { remoteAddress: peer },
    resume() {},
    async *[Symbol.asyncIterator]() {
      if (body) yield Buffer.from(body);
    },
  };
}

function makeResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    writeHead(status, headers = {}) {
      this.statusCode = status;
      Object.assign(this.headers, headers);
      return this;
    },
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body = "") {
      this.body = String(body);
    },
  };
}

async function callAuth(handler, request) {
  const response = makeResponse();
  expect(await handler(makeRequest(request), response)).toBe(true);
  return {
    status: response.statusCode,
    headers: response.headers,
    body: JSON.parse(response.body || "{}"),
  };
}

describe("案例 031 登录鉴权", () => {
  it("登录前拒绝模型请求；登录后放行；退出后旧会话立即失效", async () => {
    const auth = createDemoAuth({ username: USERNAME, password: PASSWORD, publicOrigin: ORIGIN });
    const authHandler = createDemoAuthHttpHandler(auth);
    let upstreamCalls = 0;
    const auditUsers = [];
    const gateway = createPlingGateway({
      upstream: { baseUrl: "https://llm.example/v1", apiKey: "fake-upstream-key" },
      model: "test-model",
      authorize: auth.authorize,
      onAudit: (event) => auditUsers.push(event.user),
      fetch: async () => {
        upstreamCalls += 1;
        return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "ok" } }] }), {
          headers: { "content-type": "application/json" },
        });
      },
    });
    const sessionBeforeLogin = await callAuth(authHandler, {
      url: "/api/auth/session",
    });
    expect(sessionBeforeLogin.body).toEqual({ authenticated: false, username: USERNAME, password: PASSWORD });

    const modelRequest = (cookie = "") => gateway.handle(new Request("http://gateway.local/api/llm/v1/chat/completions", {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({ model: "client-model", messages: [{ role: "user", content: "hello" }] }),
    }));

    const anonymous = await modelRequest();
    expect(anonymous.status).toBe(401);
    expect(upstreamCalls).toBe(0);

    const crossOrigin = await callAuth(authHandler, {
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: "https://attacker.example", "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(crossOrigin.status).toBe(403);

    const wrongPassword = await callAuth(authHandler, {
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: "wrong-password" }),
    });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error).toBe("INVALID_CREDENTIALS");

    const login = await callAuth(authHandler, {
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(login.status).toBe(200);
    expect(login.body).toEqual({ authenticated: true });
    const setCookie = login.headers["set-cookie"];
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).not.toContain(PASSWORD);
    const cookie = setCookie.split(";", 1)[0];

    const sessionAfterLogin = await callAuth(authHandler, {
      url: "/api/auth/session",
      headers: { cookie },
    });
    expect(sessionAfterLogin.body).toEqual({ authenticated: true, username: USERNAME, password: PASSWORD });

    const allowed = await modelRequest(cookie);
    expect(allowed.status).toBe(200);
    expect(upstreamCalls).toBe(1);
    expect(auditUsers.at(-1)).toEqual({ id: USERNAME });

    const crossOriginModel = await gateway.handle(new Request("http://gateway.local/api/llm/v1/chat/completions", {
      method: "POST",
      headers: {
        origin: "https://attacker.example",
        cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: "client-model", messages: [{ role: "user", content: "hello" }] }),
    }));
    expect(crossOriginModel.status).toBe(403);
    expect(upstreamCalls).toBe(1);

    const logout = await callAuth(authHandler, {
      method: "POST",
      url: "/api/auth/logout",
      headers: { origin: ORIGIN, cookie },
    });
    expect(logout.status).toBe(200);
    expect(logout.headers["set-cookie"]).toContain("Max-Age=0");

    const revoked = await modelRequest(cookie);
    expect(revoked.status).toBe(401);
    expect(upstreamCalls).toBe(1);
  });

  it("要求密码至少六个字符；登录失败会限流；HTTPS 会话必须带 Secure", () => {
    expect(() => createDemoAuth({ username: USERNAME, password: "12345", publicOrigin: ORIGIN })).toThrow(/6 个字符/);
    expect(createDemoAuth({ username: USERNAME, password: "123456", publicOrigin: ORIGIN }).password).toBe("123456");
    expect(() => createDemoAuth({
      username: USERNAME,
      password: PASSWORD,
      publicOrigin: "https://demo.example",
      secureCookie: false,
    })).toThrow(/Secure/);

    const httpsAuth = createDemoAuth({
      username: USERNAME,
      password: PASSWORD,
      publicOrigin: "https://demo.example",
    });
    const httpsSession = httpsAuth.login(USERNAME, PASSWORD, "peer-https");
    expect(httpsSession.ok && httpsSession.cookie).toContain("Secure");

    let now = 1_000;
    const auth = createDemoAuth({
      username: USERNAME,
      password: PASSWORD,
      publicOrigin: ORIGIN,
      maxLoginFailures: 2,
      loginWindowMs: 1_000,
      sessionTtlMs: 1_000,
      now: () => now,
    });
    expect(auth.login(USERNAME, "wrong", "peer-a").status).toBe(401);
    expect(auth.login(USERNAME, "wrong", "peer-a").status).toBe(401);
    expect(auth.login(USERNAME, PASSWORD, "peer-a").status).toBe(429);
    now += 1_001;
    const session = auth.login(USERNAME, PASSWORD, "peer-a");
    expect(session.ok).toBe(true);
    if (session.ok) {
      now += 1_001;
      expect(auth.sessionFromCookie(session.cookie.split(";", 1)[0])).toBeNull();
    }
  });
});
