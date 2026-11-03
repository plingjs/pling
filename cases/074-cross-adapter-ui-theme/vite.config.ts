import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react() as never, vue() as never],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
