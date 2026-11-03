import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "jsdom",
    // 这个案例挂了 3 条「完整 App + 悬浮窗」的端到端用例，和别的 jsdom 文件并行时会互相抢事件循环，
    // 把本来 2s 的用例拖到 5s 以上。文件串行跑，读数才是真实耗时；单条慢用例自己再写明超时。
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
