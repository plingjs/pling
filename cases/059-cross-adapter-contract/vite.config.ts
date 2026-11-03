import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Vitest 2 的类型仍指向 Vite 5，而案例使用 Vite 6；插件本身兼容两者。
  plugins: [react() as never, vue() as never],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
