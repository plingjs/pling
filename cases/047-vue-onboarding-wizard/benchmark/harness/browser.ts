import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export const CHROME_CANDIDATES = [
  process.env.PLING_CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter((path): path is string => Boolean(path));

export function findChromeExecutable(): string | null {
  return CHROME_CANDIDATES.find((path) => existsSync(path)) ?? null;
}

export interface BenchPage {
  page: Page;
  context: BrowserContext;
  errors: string[];
}

export interface DomBenchmarkHarness {
  origin: string;
  browser: Browser;
  open(approvalTimeoutMs: number): Promise<BenchPage>;
  close(): Promise<void>;
}

/**
 * 一个测试进程共用一份 Vite + Chrome；每条任务新建 BrowserContext。
 *
 * 使用本机 Chrome，不下载 Playwright 自带 Chromium；找不到时由调用方明确 skip。
 * 每条任务的新 context 隔离页面内存、审批队列和操作历史。
 */
export async function createDomBenchmarkHarness(): Promise<DomBenchmarkHarness | null> {
  const executablePath = findChromeExecutable();
  if (!executablePath) return null;

  const server: ViteDevServer = await createServer({
    root: ROOT,
    configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });

  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") throw new Error("Vite 没有返回 TCP 端口");
    const origin = `http://127.0.0.1:${address.port}`;
    const browser = await chromium.launch({ executablePath, headless: true });

    return {
      origin,
      browser,
      async open(approvalTimeoutMs: number): Promise<BenchPage> {
        const context = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "zh-CN",
        });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const query = new URLSearchParams({ approvalTimeout: String(approvalTimeoutMs) });
        await page.goto(`${origin}/demo/bench.html?${query.toString()}`, { waitUntil: "networkidle" });
        await page.getByRole("heading", { name: /APP-2047/ }).waitFor({ timeout: 5_000 });
        return { page, context, errors };
      },
      async close(): Promise<void> {
        await browser.close();
        await server.close();
      },
    };
  } catch (error) {
    await server.close();
    throw error;
  }
}
