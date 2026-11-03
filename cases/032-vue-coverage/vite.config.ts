import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const ROOT = fileURLToPath(new URL(".", import.meta.url));

/** 页面在 demo/ 下，工程根在案例目录 */
const page = (name: string): string => new URL(`./demo/${name}`, import.meta.url).pathname;

// 浏览器直连第三方模型常被 CORS 拦下。配了 VITE_AGENT_PROXY_TARGET 就由 dev server 转发：
//   VITE_AGENT_BASE_URL=/llm/v1  +  VITE_AGENT_PROXY_TARGET=https://api.deepseek.com
// 上线时这一层换成你们自己的薄 Node 层（密钥留在服务端，见 docs/TUTORIAL.md）。
// 代理只服务于 dev server，所以这里固定按 development 读（.env.local 不分模式，照样读得到）。
const proxyTarget = loadEnv("development", ROOT, "VITE_").VITE_AGENT_PROXY_TARGET?.trim();

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5193,
    strictPort: true,
    ...(proxyTarget
      ? {
          proxy: {
            "/llm": { target: proxyTarget, changeOrigin: true, rewrite: (path) => path.replace(/^\/llm/, "") },
          },
        }
      : {}),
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
