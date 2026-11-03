import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;
const proxyTarget = loadEnv("development", ROOT, "VITE_").VITE_AGENT_PROXY_TARGET?.trim();
const delegationTarget =
  loadEnv("development", ROOT, "VITE_").VITE_DELEGATION_PROXY_TARGET?.trim() || "http://127.0.0.1:5209";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5208,
    strictPort: true,
    proxy: {
      // 浏览器只访问同源 /delegation；用户 Cookie 由 Vite 代理转给凭证后端。
      "/delegation": { target: delegationTarget, changeOrigin: false },
      ...(proxyTarget
        ? {
            "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (path) => path.replace(/^\/llm/, "") },
          }
        : {}),
    },
  },
  build: {
    rollupOptions: {
      input: { index: page("index.html") },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
