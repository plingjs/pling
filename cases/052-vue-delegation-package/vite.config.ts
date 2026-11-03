import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;
const proxyTarget = loadEnv("development", ROOT, "VITE_").VITE_AGENT_PROXY_TARGET?.trim();
const env = loadEnv("development", ROOT, "VITE_");
const instanceATarget = env.VITE_DELEGATION_A_TARGET?.trim() || "http://127.0.0.1:5214";
const instanceBTarget = env.VITE_DELEGATION_B_TARGET?.trim() || "http://127.0.0.1:5215";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5213,
    strictPort: true,
    proxy: {
      // 浏览器只访问同源路径；Cookie 仍属于 5213 这个源。
      "/delegation-a": {
        target: instanceATarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/delegation-a/, "/delegation"),
      },
      "/delegation-b": {
        target: instanceBTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/delegation-b/, "/delegation"),
      },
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
