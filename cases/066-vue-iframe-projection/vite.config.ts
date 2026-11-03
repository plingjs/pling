import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;

export default defineConfig({
  plugins: [vue() as never],
  build: {
    rollupOptions: {
      input: { index: page("index.html"), frame: page("frame.html") },
    },
  },
  server: {
    port: 5286,
    strictPort: true,
  },
  test: {
    environment: "jsdom",
  },
});
