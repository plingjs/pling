import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    rollupOptions: {
      input: new URL("./demo/index.html", import.meta.url).pathname,
    },
  },
  test: {
    environment: "jsdom",
  },
});
