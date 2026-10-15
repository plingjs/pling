import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

/** vite.config 在案例根目录，`demo/` 放两张页面：迁移后（index）与迁移前（legacy） */
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;

export default defineConfig({
  plugins: [vue()],
  build: {
    rollupOptions: {
      input: { index: page("index.html"), legacy: page("legacy.html") },
    },
  },
  test: {
    environment: "jsdom",
  },
});
