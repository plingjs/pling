import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;
const proxyTarget = loadEnv("development", ROOT, "VITE_").VITE_AGENT_PROXY_TARGET?.trim();

export default defineConfig({
  plugins: [vue()],
  build: {
    rollupOptions: {
      input: { index: page("index.html"), bench: page("bench.html") },
    },
  },
  server: {
    port: 5204,
    strictPort: true,
    ...(proxyTarget
      ? {
          proxy: {
            "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (path) => path.replace(/^\/llm/, "") },
          },
        }
      : {}),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
