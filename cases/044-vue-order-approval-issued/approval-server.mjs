#!/usr/bin/env node
import { listenApprovalServer } from "./lib/approval-server.mjs";

const host = process.env.PLING_APPROVAL_HOST ?? "127.0.0.1";
const port = Number(process.env.PLING_APPROVAL_PORT ?? 5202);

try {
  const server = await listenApprovalServer({ host, port });
  process.stderr.write(`[pling-approval] ${server.url}\n`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
} catch (error) {
  process.stderr.write(`[pling-approval] 启动失败：${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
