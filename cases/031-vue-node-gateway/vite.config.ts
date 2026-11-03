import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const ROOT = fileURLToPath(new URL(".", import.meta.url));

/** 页面在 demo/ 下，工程根在案例目录 */
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;

export default defineConfig({
  plugins: [vue()],
  // 浏览器只认识同源的 /api/llm；真正的模型密钥在 5192 的独立 Node 网关里。
  // 生产环境把这一层换成你们自己的反向代理 / 网关地址即可，前端代码不用改。
  server: {
    proxy: {
      "/api/auth": {
        target: "http://127.0.0.1:5192",
        changeOrigin: true,
      },
      "/api/llm": {
        target: "http://127.0.0.1:5192",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/llm/, ""),
      },
    },
  },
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
