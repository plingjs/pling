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

export default defineConfig({
  plugins: [vue()],
  build: {
    rollupOptions: {
      input: {
        index: page("index.html"),
        agent: page("agent.html"),
      },
    },
  },
  server: {
    // 041 有两个页面入口，固定端口，避免 5173 被其它案例占用后 Vite 自动换端口。
    port: 5194,
    strictPort: true,
    ...(proxyTarget
      ? {
          proxy: {
            "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (path) => path.replace(/^\/llm/, "") },
          },
        }
      : {}),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
