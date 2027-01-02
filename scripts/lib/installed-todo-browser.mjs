import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { openSync, closeSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium as playwright } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const root = resolve(process.argv[2]);
const log = resolve(process.argv[3]);
const env = { ...process.env };
const checks = [];
const pass = (name) => {
  checks.push(name);
  console.log("PASS", name);
};
let blockedRequests = 0;
for (const port of [5219, 5220, 5221]) {
  const socket = createServer();
  await new Promise((done, reject) => {
    socket.once("error", reject);
    socket.listen(port, "127.0.0.1", done);
  });
  await new Promise((done, reject) =>
    socket.close((e) => (e ? reject(e) : done()))
  );
}
env.SURFACE_ADMIN_TOKEN = randomBytes(32).toString("hex");
env.PATH = resolve(root, "node_modules/.bin") + ":" + env.PATH;
env.NODE_ENV = "development";
const fd = openSync(log, "w");
// Isolated npm consumer is not a pnpm workspace. Run the same real entry
// points directly against the archived package graph; workspace launcher
// is independently verified in bootstrap.py.
env.SURFACE_GATEWAY_URL = "http://127.0.0.1:5219";
const launch = (args, cwd = root, extra = {}) =>
  spawn(process.execPath, args, {
    cwd,
    env: { ...env, ...extra },
    stdio: ["ignore", fd, fd],
  });
const servers = [
  launch(["services/surface-gateway/src/index.mjs"], root, {
    SURFACE_HOST: "127.0.0.1",
    SURFACE_PORT: "5219",
    SURFACE_PUBLIC_BASE_URL: env.SURFACE_GATEWAY_URL,
  }),
  launch(["examples/apps/todo-surface-auth/server/index.mjs"]),
  launch(
    [
      resolve(root, "node_modules/vite/bin/vite.js"),
      "--config",
      "./vite.config.ts",
      "--host",
      "127.0.0.1",
      "--port",
      "5220",
      "--strictPort",
    ],
    resolve(root, "examples/apps/todo-surface-auth")
  ),
];
closeSync(fd);
let browser, client;
const base = "http://127.0.0.1:5220";
let ended = false;
for (const server of servers) server.on("exit", () => (ended = true));
try {
  for (let i = 0; i < 100; i++) {
    if (ended) throw Error("dev launcher exited before web ready");
    try {
      if (
        (
          await fetch(base + "/api/health", {
            signal: AbortSignal.timeout(800),
          })
        ).ok &&
        !ended
      )
        break;
    } catch {}
    if (ended) throw Error("dev launcher exited before web ready");
    if (i === 99) throw Error("web not ready");
    await sleep(250);
  }
  browser = await playwright.launch({
    executablePath: env.PLING_CHROME_PATH,
    headless: true,
    timeout: 20000,
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 960 },
    serviceWorkers: "block",
  });
  const local = (url) =>
    ["127.0.0.1", "localhost"].includes(url.hostname) &&
    ["5219", "5220", "5221"].includes(url.port) &&
    !url.pathname.startsWith("/llm");
  await context.routeWebSocket(
    (url) => !local(url),
    (ws) => {
      blockedRequests++;
      ws.close();
    }
  );
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (local(url)) return route.continue();
    blockedRequests++;
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  let errorCount = 0;
  page.on("pageerror", () => {
    errorCount++;
  });
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/v1/") || u.pathname.startsWith("/api/"))
      console.log("HTTP", r.request().method(), u.pathname, r.status());
  });
  await page.goto(base);
  await page.getByRole("tab", { name: "Register" }).click();
  await page.locator('input[name="name"]').fill("Release test");
  await page
    .locator('input[name="email"]')
    .fill("test-" + randomBytes(4).toString("hex") + "@example.test");
  await page
    .locator('input[name="password"]')
    .fill(randomBytes(15).toString("hex"));
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Sign out" }).waitFor();
  const readRows = async () => {
    const r = await context.request.get(base + "/api/todos");
    assert.equal(r.status(), 200);
    return (await r.json()).todos;
  };
  const baseline = await readRows();
  assert.equal(baseline.length, 3);
  const readDOM = async () =>
    page.locator('ul[aria-label="Todo records"] li').evaluateAll((rows) =>
      rows.map((el) => ({
        id: el.querySelector(".item__id").textContent,
        text: el.querySelector(".item__text").textContent,
        done: el.querySelector('input[type="checkbox"]').checked,
      }))
    );
  const projection = (rows) =>
    rows.map(({ id, text, done }) => ({ id, text, done }));
  const verifyDOM = async (rows) => {
    let observed;
    for (let i = 0; i < 50; i++) {
      observed = await readDOM();
      if (JSON.stringify(observed) === JSON.stringify(projection(rows))) return;
      await sleep(100);
    }
    assert.deepEqual(
      observed,
      projection(rows),
      "mounted DOM does not match full business list"
    );
  };
  await verifyDOM(baseline);
  pass("authenticated-seed");
  await page.getByRole("button", { name: "Enable external access" }).click();
  await page.getByText("Page connected", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Create pairing code" }).click();
  let code;
  try {
    code = await page.locator("#pairing-title").textContent();
  } catch (e) {
    const error = await page
      .locator(".surface__error")
      .textContent({ timeout: 1000 })
      .catch(() => null);
    console.log(
      "pairing error",
      error?.replace(/plg_[A-Za-z0-9_-]+/g, "[redacted]")
    );
    throw e;
  }
  assert.ok(code?.trim());
  const claim = execFileSync(
    process.execPath,
    [
      "examples/apps/todo-surface-auth/scripts/claim.mjs",
      code.trim(),
      "--agent",
      "browser-acceptance",
    ],
    {
      cwd: root,
      env,
      encoding: "utf8",
      timeout: 10000,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  const config = JSON.parse(claim.split("MCP client configuration:\n")[1])
    .mcpServers["pling-todo"];
  assert.equal(new URL(config.url).origin, "http://127.0.0.1:5219");
  assert.match(config.headers.Authorization, /^Bearer .+/);
  await page.getByText("Agent connected", { exact: true }).waitFor();
  client = new Client({ name: "pling-browser-acceptance", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(config.url), {
      requestInit: { headers: config.headers },
    })
  );
  const tools = (await client.listTools()).tools.map((x) => x.name).sort();
  assert.deepEqual(tools, [
    "pling_surface_approval_status",
    "pling_surface_describe",
    "pling_surface_invoke",
  ]);
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError)
      console.log(
        "MCP error",
        name,
        String(result.content?.[0]?.text).replace(
          /plg_[A-Za-z0-9_-]+/g,
          "[redacted]"
        )
      );
    assert.notEqual(result.isError, true, "MCP tool error " + name);
    return result.content[0].text;
  };
  const desc = JSON.parse(await call("pling_surface_describe"));
  assert.ok(
    desc.capabilities.some((x) => x.id === "add_task"),
    "describe missing add_task"
  );
  pass("pair-and-discover");
  const text = "Release gate " + randomBytes(5).toString("hex");
  const added = JSON.parse(
    await call("pling_surface_invoke", {
      capability: "add_task",
      input: { text },
    })
  );
  assert.equal(added.state, "done");
  assert.equal(added.response?.ok, true);
  assert.ok(added.response?.result?.result);
  assert.equal(added.response?.result?.error, undefined);
  await page.getByText(text, { exact: true }).waitFor();
  const afterAdd = await readRows();
  assert.equal(afterAdd.length, baseline.length + 1);
  const row = afterAdd.find((x) => x.text === text);
  assert.ok(row?.id);
  assert.equal(row.done, false);
  assert.deepEqual(
    afterAdd.filter((x) => x.id !== row.id),
    baseline
  );
  await verifyDOM(afterAdd);
  pass("add-readback");
  const toggled = JSON.parse(
    await call("pling_surface_invoke", {
      capability: "toggle",
      input: { record: row.id },
    })
  );
  assert.equal(toggled.state, "done");
  assert.equal(toggled.response?.ok, true);
  assert.ok(toggled.response?.result?.result);
  assert.equal(toggled.response?.result?.error, undefined);
  const afterToggle = afterAdd.map((x) =>
    x.id === row.id ? { ...x, done: true } : x
  );
  assert.deepEqual(await readRows(), afterToggle);
  await verifyDOM(afterToggle);
  pass("toggle-readback");
  const describedAfter = JSON.parse(await call("pling_surface_describe"));
  assert.ok(describedAfter.capabilities.some((x) => x.id === "delete"));
  const pending = await call("pling_surface_invoke", {
    capability: "delete",
    input: { record: row.id },
  });
  assert.match(pending, /Waiting for user confirmation/);
  const requestId = pending.match(/requestId:\s*(\S+)/)?.[1];
  assert.ok(requestId);
  await page.getByTestId("external-approval").waitFor();
  assert.match(
    await page.getByTestId("external-approval").innerText(),
    new RegExp(row.id)
  );
  assert.equal(
    JSON.parse(await call("pling_surface_approval_status", { requestId }))
      .state,
    "pending_approval"
  );
  assert.deepEqual(await readRows(), afterToggle);
  await page.getByText(text, { exact: true }).waitFor();
  await verifyDOM(afterToggle);
  pass("pending-delete-no-write");
  await page.getByTestId("external-deny").click();
  let final;
  for (let i = 0; i < 30; i++) {
    final = JSON.parse(
      await call("pling_surface_approval_status", { requestId })
    );
    if (final.state === "done") break;
    await sleep(200);
  }
  assert.equal(final.state, "done");
  assert.equal(final.response?.result?.error?.code, "PERMISSION_DENIED");
  assert.equal(final.response?.result?.result, undefined);
  assert.deepEqual(await readRows(), afterToggle);
  await page.getByText(text, { exact: true }).waitFor();
  await verifyDOM(afterToggle);
  pass("deny-readback");
  await page.getByRole("button", { name: "Revoke Agent" }).click();
  await page
    .getByText("Agent connected", { exact: true })
    .waitFor({ state: "hidden" });
  let rejected = false;
  try {
    const r = await client.callTool({
      name: "pling_surface_describe",
      arguments: {},
    });
    rejected = r.isError === true;
  } catch {
    rejected = true;
  }
  assert.equal(rejected, true);
  // Distinguish an authorization rejection from an arbitrary SDK/network error.
  const revoked = await fetch(config.url, {
    method: "POST",
    headers: {
      ...config.headers,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(revoked.status, 401);
  assert.equal((await revoked.json()).error?.code, "AGENT_SESSION_INVALID");
  assert.deepEqual(await readRows(), afterToggle);
  await verifyDOM(afterToggle);
  pass("revoke-old-session");
  await client.close();
  await page.getByRole("button", { name: "Create pairing code" }).click();
  const narrowCode = (
    await page.locator("#pairing-title").textContent()
  ).trim();
  const narrowedScope = ["delete@" + row.id, "delete@" + baseline[0].id];
  const claimResponse = await fetch("http://127.0.0.1:5219/v1/agent-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code: narrowCode,
      agentId: "narrowed-browser-acceptance",
      scope: narrowedScope,
    }),
  });
  assert.equal(claimResponse.status, 201);
  const narrowClaim = await claimResponse.json();
  assert.deepEqual(narrowClaim.scope, narrowedScope);
  assert.equal(new URL(narrowClaim.mcpUrl).origin, env.SURFACE_GATEWAY_URL);
  await page.getByText("Agent connected", { exact: true }).waitFor();
  client = new Client({ name: "pling-browser-narrowed", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(narrowClaim.mcpUrl), {
      requestInit: {
        headers: { Authorization: "Bearer " + narrowClaim.token },
      },
    })
  );
  const narrowDesc = JSON.parse(await call("pling_surface_describe"));
  assert.deepEqual(
    narrowDesc.capabilities.map((x) => x.id),
    ["delete"]
  );
  const blocked = await client.callTool({
    name: "pling_surface_invoke",
    arguments: { capability: "delete", input: { record: baseline[1].id } },
  });
  assert.equal(blocked.isError, true);
  assert.match(blocked.content[0].text, /outside this Agent session scope/);
  assert.equal(await page.getByTestId("external-approval").count(), 0);
  assert.deepEqual(await readRows(), afterToggle);
  const narrowPending = await call("pling_surface_invoke", {
    capability: "delete",
    input: { record: row.id },
  });
  assert.match(narrowPending, /Waiting for user confirmation/);
  const narrowRequest = narrowPending.match(/requestId:\s*(\S+)/)?.[1];
  assert.ok(narrowRequest);
  await page.getByTestId("external-approval").waitFor();
  assert.equal(
    JSON.parse(
      await call("pling_surface_approval_status", { requestId: narrowRequest })
    ).state,
    "pending_approval"
  );
  assert.deepEqual(await readRows(), afterToggle);
  await verifyDOM(afterToggle);
  await page.getByTestId("external-deny").click();
  let narrowFinal;
  for (let i = 0; i < 30; i++) {
    narrowFinal = JSON.parse(
      await call("pling_surface_approval_status", { requestId: narrowRequest })
    );
    if (narrowFinal.state === "done") break;
    await sleep(200);
  }
  assert.equal(narrowFinal.state, "done");
  assert.equal(narrowFinal.response?.result?.error?.code, "PERMISSION_DENIED");
  assert.equal(narrowFinal.response?.result?.result, undefined);
  assert.deepEqual(await readRows(), afterToggle);
  await verifyDOM(afterToggle);
  pass("narrowed-record-scope");
  // A distinct request for the disposable record is approved in the mounted
  // page. The full independent BFF and DOM list must return to the exact seed.
  const allowPending = await call("pling_surface_invoke", {
    capability: "delete",
    input: { record: row.id },
  });
  assert.match(allowPending, /Waiting for user confirmation/);
  const allowRequest = allowPending.match(/requestId:\s*(\S+)/)?.[1];
  assert.ok(allowRequest && allowRequest !== narrowRequest);
  await page.getByTestId("external-approval").waitFor();
  assert.match(
    await page.getByTestId("external-approval").innerText(),
    new RegExp(row.id)
  );
  assert.deepEqual(await readRows(), afterToggle);
  await verifyDOM(afterToggle);
  await page.getByTestId("external-allow").click();
  let allowFinal;
  for (let i = 0; i < 30; i++) {
    allowFinal = JSON.parse(
      await call("pling_surface_approval_status", { requestId: allowRequest })
    );
    if (allowFinal.state === "done") break;
    await sleep(200);
  }
  assert.equal(allowFinal.state, "done");
  assert.equal(allowFinal.response?.ok, true);
  assert.ok(allowFinal.response?.result?.result);
  assert.equal(allowFinal.response?.result?.error, undefined);
  assert.deepEqual(await readRows(), baseline);
  await verifyDOM(baseline);
  pass("approve-readback");
  assert.equal(errorCount, 0, "unexpected browser page errors");
  assert.equal(blockedRequests, 0, "attempted non-local or model HTTP request");
  pass("no-model-or-page-errors");
  writeFileSync(
    resolve(root, "business-result.json"),
    JSON.stringify({
      browserVersion: browser.version(),
      checks,
      modelRequests: blockedRequests,
    })
  );
  console.log("PASS Chromium " + browser.version() + "; no model calls");
} finally {
  try {
    await client?.close();
  } catch {}
  try {
    await browser?.close();
  } catch {}
  for (const server of servers)
    try {
      server.kill("SIGTERM");
    } catch {}
  await Promise.race([
    Promise.all(
      servers.map((server) =>
        server.exitCode !== null
          ? Promise.resolve()
          : new Promise((r) => server.once("exit", r))
      )
    ),
    sleep(4000),
  ]);
  for (const server of servers)
    if (server.exitCode === null && server.signalCode === null)
      try {
        server.kill("SIGKILL");
      } catch {}
}
