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

// The suite hook must outlive these individual startup phases. Keep the
// deadlines separate so a failed CI run identifies the slow phase, and close
// a resource that arrives after the caller has already timed out.
export const DOM_HARNESS_SETUP_TIMEOUT_MS = 65_000;
const VITE_CREATE_TIMEOUT_MS = 15_000;
const VITE_LISTEN_TIMEOUT_MS = 10_000;
const CHROME_LAUNCH_TIMEOUT_MS = 20_000;
const CHROME_PHASE_TIMEOUT_MS = CHROME_LAUNCH_TIMEOUT_MS + 5_000;

export async function runStartupPhase<T>(
  label: string,
  timeoutMs: number,
  start: () => Promise<T>,
  disposeLate?: (value: T) => Promise<void>,
): Promise<T> {
  const started = performance.now();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = Promise.resolve().then(start);
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new Error(`case046 ${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  // A timeout cannot cancel createServer/listen. Dispose a late result
  // independently of the rejected setup promise, without masking its error.
  void pending.then(async (value) => {
    if (timedOut && disposeLate) await disposeLate(value);
  }, () => {}).catch((error) => console.error(`case046 ${label} late cleanup failed`, error));
  try {
    const result = await Promise.race([pending, deadline]);
    console.info(`case046 ${label}: ${Math.round(performance.now() - started)}ms`);
    return result;
  } catch (error) {
    throw new Error(`case046 ${label} failed after ${Math.round(performance.now() - started)}ms`, { cause: error });
  } finally {
    clearTimeout(timer);
  }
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
 * 一个测试进程共用一份 Vite + Chrome；每条任务仍然新建 BrowserContext。
 *
 * 不下载 Playwright 自带 Chromium：使用本机 Chrome，找不到就明确 skip，避免 CI 悄悄
 * 换成另一个浏览器后把结果当成同一实验。每条任务的新 context 负责隔离 localStorage、
 * cookie、页面内存、筛选状态与审批记忆。
 */
export async function createDomBenchmarkHarness(): Promise<DomBenchmarkHarness | null> {
  const executablePath = findChromeExecutable();
  if (!executablePath) return null;

  const server: ViteDevServer = await runStartupPhase("vite-create", VITE_CREATE_TIMEOUT_MS, () => createServer({
    root: ROOT,
    configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
    logLevel: "error",
    // 基准测试可能与开发服务器并行运行：临时服务必须拿系统分配的端口，
    // 不能继承 vite.config.ts 的固定端口，也不能因为端口占用而失败。
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  }), (lateServer) => lateServer.close());

  try {
    await runStartupPhase("vite-listen", VITE_LISTEN_TIMEOUT_MS, () => server.listen(), () => server.close());
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") throw new Error("Vite 没有返回 TCP 端口");
    const origin = `http://127.0.0.1:${address.port}`;
    const browser = await runStartupPhase("chrome-launch", CHROME_PHASE_TIMEOUT_MS,
      () => chromium.launch({ executablePath, headless: true, timeout: CHROME_LAUNCH_TIMEOUT_MS }),
      (lateBrowser) => lateBrowser.close());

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
        await page.getByRole("heading", { name: /订单后台/ }).waitFor({ timeout: 5_000 });
        return { page, context, errors };
      },
      async close(): Promise<void> {
        try {
          await browser.close();
        } finally {
          await server.close();
        }
      },
    };
  } catch (error) {
    try {
      await server.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "case046 startup and Vite cleanup failed");
    }
    throw error;
  }
}
