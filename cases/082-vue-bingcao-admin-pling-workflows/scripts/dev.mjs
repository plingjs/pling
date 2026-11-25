import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const children = [];
let stopping = false;

if (!(await healthy("http://127.0.0.1:5192/health"))) {
  const gateway = spawn(process.execPath, ["examples/gateway.mjs"], { cwd: repoRoot, env: process.env, stdio: "inherit" });
  children.push(gateway);
  gateway.on("exit", (code) => {
    if (!stopping && code !== 0) process.stderr.write("[bingcao-pling] model gateway stopped; the local business demo remains available.\n");
  });
  await waitFor("http://127.0.0.1:5192/health", 6000);
}

const vite = spawn(pnpm, ["exec", "vite", "--config", "./vite.config.ts", "--host", "127.0.0.1", "--port", "5262", "--strictPort"], {
  cwd: packageRoot,
  env: process.env,
  stdio: "inherit",
});
children.push(vite);
vite.on("exit", (code) => { if (!stopping && code !== 0) shutdown(); });

process.stderr.write("[bingcao-workflows] Pling-integrated  http://127.0.0.1:5262/demo/?lang=zh\n");
process.stderr.write("[bingcao-workflows] baseline          http://127.0.0.1:5262/demo/?mode=baseline&lang=zh\n");
process.stderr.write("[bingcao-workflows] both modes share this origin's localStorage workspace.\n");

function shutdown(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill(signal);
}

async function healthy(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(700) })).ok; }
  catch { return false; }
}

async function waitFor(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await healthy(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  process.stderr.write("[bingcao-pling] model gateway is unavailable; continuing without model chat.\n");
  const gateway = children[0];
  if (gateway && !gateway.killed) gateway.kill();
}

process.on("SIGINT", () => { shutdown("SIGINT"); setTimeout(() => process.exit(0), 200); });
process.on("SIGTERM", () => { shutdown("SIGTERM"); setTimeout(() => process.exit(0), 200); });
