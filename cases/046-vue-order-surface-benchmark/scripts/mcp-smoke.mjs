#!/usr/bin/env node
/**
 * 不依赖 Codex / Claude 的端到端 smoke：
 *   MCP stdio client → mcp-server.mjs → loopback bridge → 模拟业务页面
 *
 * 模拟页面会自动“允许”审批，只用于验证协议闭环；真人确认由 demo 页面完成。
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const CASE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "http://localhost:5203";
const TOKEN = "pling-demo-local";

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

function onPageMessage(socket, message) {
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
    setTimeout(() => {
      socket.send(
        JSON.stringify({
          type: "response",
          requestId: message.requestId,
          response: {
            protocol: "pling.surface/0.1",
            id: message.requestId,
            ok: true,
            result: { result: { ok: true, warning: "smoke 页面自动允许" } },
          },
        }),
      );
    }, 30);
  }
}

try {
  const url = await bridgeReady;
  const page = await connectPage(url);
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

  await new Promise((resolve) => setTimeout(resolve, 60));
  const status = await rpc("tools/call", { name: "pling_surface_approval_status", arguments: { requestId } });
  const final = JSON.parse(status.content[0].text);
  if (final.state !== "done") throw new Error(`审批状态应为 done，实际是 ${final.state}`);
  console.log("status:", final.state, final.response.result);
  page.close();
  console.log("✓ MCP stdio → loopback bridge → Surface 闭环通过");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (stderr) console.error(stderr.trim());
  process.exitCode = 1;
} finally {
  child.kill("SIGTERM");
}
