/**
 * 一条命令起两个进程：
 *   5192  @plingjs/server 网关（模型密钥在这里）
 *   5191  Vite（浏览器访问同源 /api/auth 与 /api/llm，由 Vite 代理到 5192）
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

const gateway = spawn(process.execPath, ["server.mjs"], {
  cwd: root,
  stdio: "inherit",
});
const web = spawn(pnpm, ["exec", "vite", "--config", "./vite.config.ts", "--port", "5191", "--strictPort"], {
  cwd: root,
  stdio: "inherit",
});

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  gateway.kill("SIGINT");
  web.kill("SIGINT");
  setTimeout(() => process.exit(code), 300).unref();
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
gateway.on("exit", (code) => {
  if (!stopping) stop(code ?? 1);
});
web.on("exit", (code) => {
  if (!stopping) stop(code ?? 1);
});
