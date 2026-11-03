import { createServer as createViteServer } from "vite";
import { startContinuityServer } from "../server.mjs";

const backend = await startContinuityServer();
process.env.VITE_CONTINUITY_PROXY_TARGET = backend.url;

const vite = await createViteServer({
  configFile: new URL("../vite.config.ts", import.meta.url).pathname,
  server: {
    port: Number(process.env.PLING_VITE_PORT ?? 5189),
    strictPort: true,
    open: "/demo/",
  },
});
await vite.listen();
vite.printUrls();
console.info(`[pling] continuity proxy ${backend.url} → /pling/continuity`);

const shutdown = async () => {
  await vite.close();
  await backend.close();
  process.exit(0);
};
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
