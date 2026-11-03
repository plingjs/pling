import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { listenDelegationServer } from "./lib/delegation-server.mjs";
import { createSharedDelegationStore } from "./lib/delegation-store.mjs";
import { createSharedFileDelegationEventBus } from "./lib/delegation-events.mjs";

const port = Number(process.env.DELEGATION_PORT ?? 5214);
const instanceId = process.env.DELEGATION_INSTANCE ?? `instance-${port}`;
const dataDir = process.env.DELEGATION_DATA_DIR ?? fileURLToPath(new URL("./.data", import.meta.url));
const sessionSecret = process.env.DELEGATION_SESSION_SECRET ?? "pling-052-local-demo-secret";
const pollMs = Number(process.env.DELEGATION_EVENT_POLL_MS ?? 50);

mkdirSync(dataDir, { recursive: true });
const store = createSharedDelegationStore({
  filePath: join(dataDir, "credentials.json"),
  ttlMs: 10 * 60_000,
});
const events = createSharedFileDelegationEventBus({
  filePath: join(dataDir, "events.jsonl"),
  pollMs,
});

const running = await listenDelegationServer({
  port,
  store,
  events,
  instanceId,
  sessionSecret,
});

console.log(`pling: delegation ${instanceId} → ${running.url}`);
console.log(`pling: shared data directory → ${dataDir}`);
console.log("pling: reference only; replace the file store, event log and demo session with production adapters.");

const stop = async () => {
  await running.close();
  process.exit(0);
};

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
