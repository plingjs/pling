import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;

// 浏览器直连第三方模型常被 CORS 拦下。配了 VITE_AGENT_PROXY_TARGET 就由 dev server 转发：
//   VITE_AGENT_BASE_URL=/llm/v1  +  VITE_AGENT_PROXY_TARGET=https://api.deepseek.com
// 上线时这一层换成你们自己的薄 Node 层（密钥留在服务端，见 docs/TUTORIAL.md）。
const proxyTarget = loadEnv("development", ROOT, "VITE_").VITE_AGENT_PROXY_TARGET?.trim();
const approvalTarget = loadEnv("development", ROOT, "VITE_").VITE_PLING_APPROVAL_PROXY_TARGET?.trim() || "http://127.0.0.1:5202";

export default defineConfig({
  plugins: [vue()],
  build: {
    rollupOptions: {
      input: { index: page("index.html") },
    },
  },
  server: {
    // 044 的 loopback 桥默认只接受这个 origin；固定端口，避免自动换端口后握手失败。
    // 5200 与 042 / 043 的端口分开，多个案例可以同时打开。
    port: 5200,
    strictPort: true,
    proxy: {
      // 页面只请求同源 /approval；用户会话 Cookie 也只在这个源下保存。
      "/approval": { target: approvalTarget, changeOrigin: false },
      ...(proxyTarget
        ? {
            "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (path) => path.replace(/^\/llm/, "") },
          }
        : {}),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
