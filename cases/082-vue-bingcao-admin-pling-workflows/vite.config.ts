import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vue()],
  envDir: fileURLToPath(new URL("../../examples", import.meta.url)),
  resolve: { dedupe: ["vue"] },
  server: {
    host: "127.0.0.1",
    port: 5262,
    strictPort: true,
    proxy: {
      "/api/agent": {
        target: "http://127.0.0.1:5192",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/agent/, ""),
      },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
  },
});
