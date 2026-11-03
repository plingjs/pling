#!/usr/bin/env node
/**
 * 不依赖 Codex / Claude 的端到端 smoke：
 *   MCP stdio client → mcp-server.mjs → loopback bridge → 模拟业务页面
 *
 * 模拟页面不会让 Agent 代批准：用户会话先让后端签发 challenge，再 grant / consume
 * 一次性 receipt，消费成功后才把真实结果回给 MCP。真人确认由 demo 页面完成。
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { listenApprovalServer } from "../lib/approval-server.mjs";

const CASE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "http://localhost:5200";
const TOKEN = "pling-demo-local";
let approvalServer = null;

const child = spawn(process.execPath, ["mcp-server.mjs"], {
  cwd: CASE_ROOT,
  env: {
    ...process.env,
    PLING_SURFACE_BRIDGE_PORT: "0",
    PLING_SURFACE_APP_URL: `${ORIGIN}/demo/`,
    PLING_SURFACE_TOKEN: TOKEN,
  },
  stdio: ["pipe", "pipe", "pipe"],
});

let stderr = "";
const bridgeReady = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("等待 MCP server 启动超时")), 5_000);
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
    const match = stderr.match(/loopback bridge (ws:\/\/127\.0\.0\.1:\d+\/surface)/);
    if (!match) return;
    clearTimeout(timer);
    resolve(match[1]);
  });
  child.once("exit", (code) => {
    clearTimeout(timer);
    reject(new Error(`MCP server 提前退出（${code}）\n${stderr}`));
  });
});

const responses = new Map();
let seq = 0;
let stdoutBuffer = "";
child.stdout.on("data", (chunk) => {
  stdoutBuffer += chunk.toString();
  for (;;) {
    const newline = stdoutBuffer.indexOf("\n");
    if (newline < 0) break;
    const line = stdoutBuffer.slice(0, newline).trim();
    stdoutBuffer = stdoutBuffer.slice(newline + 1);
    if (!line) continue;
    const message = JSON.parse(line);
    const waiter = responses.get(message.id);
    if (!waiter) continue;
    responses.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  }
});

function rpc(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    responses.set(id, { resolve, reject });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

function connectPage(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${url}?token=${TOKEN}`, { origin: ORIGIN });
    socket.once("error", reject);
    socket.once("open", () => {
      socket.send(JSON.stringify({ type: "hello", protocol: "pling.bridge/0.1", app: "smoke-page" }));
      socket.on("message", (raw) => onPageMessage(socket, JSON.parse(raw.toString())));
      resolve(socket);
    });
  });
}

async function postApproval(baseUrl, path, { cookie, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await response.json();
  if (!response.ok || value.ok === false) {
    throw new Error(`审批后端 ${path} 失败：${value.error?.code ?? response.status}`);
  }
  return { value, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

function argsHash(input) {
  const canonical = JSON.stringify(
    Object.fromEntries(Object.entries(input ?? {}).sort(([a], [b]) => a.localeCompare(b))),
  );
  return createHash("sha256").update(canonical).digest("hex");
}

async function consumeReceipt(message, approvalBase) {
  const session = await postApproval(approvalBase, "/approval/session");
  const challenge = await postApproval(approvalBase, "/approval/challenge", {
    cookie: session.cookie,
    body: {
      draft: {
        requestId: message.requestId,
        capability: message.request.capability,
        record: message.request.input?.record ?? null,
        argsHash: argsHash(message.request.input),
        agentId: message.agent?.id ?? "pling-local-mcp",
        sessionId: message.agent?.sessionId ?? "smoke-session",
        expiresAt: Date.now() + 60_000,
      },
    },
  });
  const granted = await postApproval(approvalBase, "/approval/grant", {
    cookie: session.cookie,
    body: { challengeId: challenge.value.challengeId, challengeToken: challenge.value.challengeToken },
  });
  await postApproval(approvalBase, "/approval/consume", {
    cookie: session.cookie,
    body: { token: granted.value.token, challengeId: challenge.value.challengeId },
  });
  return { receiptId: granted.value.receiptId, expiresAt: challenge.value.expiresAt };
}

function onPageMessage(socket, message, approvalBase) {
  if (message.type !== "request") return;
  if (message.request.method === "describe") {
    socket.send(
      JSON.stringify({
        type: "response",
        requestId: message.requestId,
        response: {
          protocol: "pling.surface/0.1",
          id: message.requestId,
          ok: true,
          result: {
            protocol: "pling.surface/0.1",
            app: "smoke-page",
            capabilities: [
              {
                id: "approve@order",
                description: "审批通过订单",
                inputSchema: { type: "object", required: ["record"] },
                effect: "write",
                approval: "ask",
                fidelity: "high",
                source: "declared",
                record: { param: "record", total: 1, offscreen: 0 },
              },
            ],
            context: { records: [{ id: "SO-1001", fields: { 状态: "待审批" } }] },
          },
        },
      }),
    );
    return;
  }

  if (message.request.method === "invoke") {
    socket.send(
      JSON.stringify({
        type: "approval_pending",
        requestId: message.requestId,
        approval: {
          description: "模拟：审批通过订单 SO-1001",
          args: message.request.input ?? {},
          kind: "write",
          approval: "ask",
          expiresAt: Date.now() + 60_000,
        },
      }),
    );
    void consumeReceipt(message, approvalBase)
      .then((receipt) => {
        socket.send(
          JSON.stringify({
            type: "response",
            requestId: message.requestId,
            response: {
              protocol: "pling.surface/0.1",
              id: message.requestId,
              ok: true,
              result: { result: { ok: true, warning: `回执 ${receipt.receiptId} 已消费` } },
            },
          }),
        );
      })
      .catch((error) => {
        socket.send(
          JSON.stringify({
            type: "response",
            requestId: message.requestId,
            response: {
              protocol: "pling.surface/0.1",
              id: message.requestId,
              ok: true,
              result: { error: { code: "PERMISSION_DENIED", message: error instanceof Error ? error.message : String(error) } },
            },
          }),
        );
      });
  }
}

async function waitForStatus(requestId, wanted, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await rpc("tools/call", { name: "pling_surface_approval_status", arguments: { requestId } });
    const value = JSON.parse(status.content[0].text);
    if (value.state === wanted) return { status, value };
    if (value.state === "done") return { status, value };
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`等待 status=${wanted} 超时`);
}

try {
  approvalServer = await listenApprovalServer();
  const url = await bridgeReady;
  const page = await new Promise((resolve, reject) => {
    const socket = new WebSocket(`${url}?token=${TOKEN}`, { origin: ORIGIN });
    socket.once("error", reject);
    socket.once("open", () => {
      socket.send(JSON.stringify({ type: "hello", protocol: "pling.bridge/0.1", app: "smoke-page" }));
      socket.on("message", (raw) => onPageMessage(socket, JSON.parse(raw.toString()), approvalServer.url));
      resolve(socket);
    });
  });
  await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "smoke", version: "0" } });
  const tools = await rpc("tools/list");
  console.log("tools:", tools.tools.map((tool) => tool.name).join(", "));

  const description = await rpc("tools/call", { name: "pling_surface_describe", arguments: {} });
  console.log("describe:", description.content[0].text.slice(0, 120).replace(/\s+/g, " "), "…");

  const invocation = await rpc("tools/call", {
    name: "pling_surface_invoke",
    arguments: { capability: "approve@order", input: { record: "SO-1001" } },
  });
  console.log("invoke:", invocation.content[0].text.replace(/\s+/g, " ").slice(0, 180), "…");
  const requestId = invocation.content[0].text.match(/requestId: (\S+)/)?.[1];
  if (!requestId) throw new Error("invoke 没有返回 requestId");

  const { status, value: final } = await waitForStatus(requestId, "done");
  if (final.state !== "done") throw new Error(`审批状态应为 done，实际是 ${final.state}`);
  if (final.response?.result?.result?.ok !== true) throw new Error("页面没有返回成功的业务结果");
  if (/apx_|apr_/.test(JSON.stringify([invocation, status]))) throw new Error("审批 token 泄漏到了 MCP 输出");
  console.log("status:", final.state, final.response.result);
  page.close();
  console.log("✓ MCP stdio → loopback bridge → 用户会话 grant/consume receipt → done");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (stderr) console.error(stderr.trim());
  process.exitCode = 1;
} finally {
  child.kill("SIGTERM");
  await approvalServer?.close();
}
