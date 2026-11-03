import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = new URL(".", import.meta.url).pathname;
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;
const proxyTarget = loadEnv("development", ROOT, "VITE_").VITE_AGENT_PROXY_TARGET?.trim();

export default defineConfig({
  // Vitest 2 的类型仍指向 Vite 5，而案例使用 Vite 6；插件本身兼容两者。
  plugins: [react() as never, vue() as never],
  server: proxyTarget
    ? {
        proxy: {
          "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (path) => path.replace(/^\/llm/, "") },
        },
      }
    : undefined,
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
