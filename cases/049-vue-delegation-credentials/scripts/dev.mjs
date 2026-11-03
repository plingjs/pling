import { spawn } from "node:child_process";

const children = [];

const shutdown = (code) => {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exitCode = code;
};

const run = (command, args) => {
  const child = spawn(command, args, { stdio: "inherit", env: process.env });
  children.push(child);
  child.on("exit", (code, signal) => {
    if (signal) return;
    if (code && code !== 0) shutdown(code);
  });
};

run(process.execPath, ["delegation-server.mjs"]);
run("vite", ["--config", "./vite.config.ts", "--open", "/demo/"]);

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
