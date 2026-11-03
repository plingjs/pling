import { createServer } from "node:http";
import { toNodeHandler } from "@plingjs/server";
import { createDemoAuthHttpHandler } from "./demo-auth.mjs";

export function createPlingDemoServer({ auth, gateway }) {
  const handleGateway = toNodeHandler(gateway);
  const handleAuth = createDemoAuthHttpHandler(auth);

  return createServer((req, res) => {
    void (async () => {
      if (await handleAuth(req, res)) return;
      await handleGateway(req, res);
    })().catch((error) => {
      if (res.headersSent) {
        res.destroy(error instanceof Error ? error : undefined);
        return;
      }
      const body = JSON.stringify({ error: { code: "DEMO_SERVER_ERROR", message: "服务暂时不可用" } });
      res.writeHead(500, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(body),
      });
      res.end(body);
    });
  });
}
