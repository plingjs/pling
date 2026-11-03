import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const children = [];
const dataDir = process.env.DELEGATION_DATA_DIR ?? fileURLToPath(new URL("../.data", import.meta.url));
const sessionSecret = process.env.DELEGATION_SESSION_SECRET ?? "pling-051-local-demo-secret";
mkdirSync(dataDir, { recursive: true });

const shutdown = (code) => {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exitCode = code;
};

const run = (command, args, env = {}) => {
  const child = spawn(command, args, { stdio: "inherit", env: { ...process.env, ...env } });
  children.push(child);
  child.on("exit", (code, signal) => {
    if (signal) return;
    if (code && code !== 0) shutdown(code);
  });
};

run(process.execPath, ["delegation-server.mjs"], {
  DELEGATION_PORT: "5211",
  DELEGATION_INSTANCE: "A",
  DELEGATION_DATA_DIR: dataDir,
  DELEGATION_SESSION_SECRET: sessionSecret,
});
run(process.execPath, ["delegation-server.mjs"], {
  DELEGATION_PORT: "5212",
  DELEGATION_INSTANCE: "B",
  DELEGATION_DATA_DIR: dataDir,
  DELEGATION_SESSION_SECRET: sessionSecret,
});
run("vite", ["--config", "./vite.config.ts", "--open", "/demo/"]);

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
