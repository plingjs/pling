import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = new URL(".", import.meta.url).pathname;
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;
const env = loadEnv("development", ROOT, "VITE_");
const proxyTarget = env.VITE_AGENT_PROXY_TARGET?.trim();
const continuityTarget = env.VITE_CONTINUITY_PROXY_TARGET?.trim() || "http://127.0.0.1:5190";

export default defineConfig({
  server: {
    proxy: {
      ...(proxyTarget
        ? {
            "/llm": {
              target: proxyTarget,
              changeOrigin: true,
              rewrite: (path: string) => path.replace(/^\/llm/, ""),
            },
          }
        : {}),
      "/pling/continuity": { target: continuityTarget },
    },
  },
  build: {
    rollupOptions: {
      input: { index: page("index.html") },
    },
  },
  test: {
    environment: "jsdom",
  },
});
