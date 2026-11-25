import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vue()],
  resolve: { dedupe: ["vue"] },
  server: {
    host: "127.0.0.1",
    port: 5260,
    strictPort: true,
    proxy: {
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
  },
});
