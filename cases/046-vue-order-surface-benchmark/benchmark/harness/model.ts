import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createOpenAiLlm, resolveAgentConfig } from "@plingjs/agent";
import {
  BENCH_MODEL_DEFAULTS,
  type BenchLlm,
  type BenchModelSettings,
  type BenchModelSettingsResult,
  type TokenUsage,
  type UsageMeter,
} from "./model-contract";

export * from "./model-contract";

// Vitest 会把 import.meta.url 变成 http:// 形式，不能在这里用 fileURLToPath。
// 基准的 vitest cwd 就是案例根目录；独立 Node 运行时也应从案例根目录启动。
const ROOT = process.cwd();

const numberFrom = (value: unknown, fallback: number): number => {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const textFrom = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function createUsageMeter(): UsageMeter {
  let usage: TokenUsage = { input: 0, output: 0, total: 0 };
  return {
    reset() {
      usage = { input: 0, output: 0, total: 0 };
    },
    add(next) {
      if (!next) return;
      usage.input += Math.max(0, next.input ?? 0);
      usage.output += Math.max(0, next.output ?? 0);
      usage.total += Math.max(0, next.total ?? 0);
    },
    snapshot() {
      return { ...usage };
    },
  };
}

/**
 * 从 Vite 的环境文件 + 进程环境读模型条件。
 *
 * 基准刻意不接受应用自己的 system prompt / temperature：这些会改变对照条件。
 * 模型名、地址、密钥仍复用仓库统一的 VITE_AGENT_* 约定，避免开发者再记一套配置。
 */
export function readBenchModelSettings(
  env: Record<string, unknown> = {},
  options: { loadFiles?: boolean; loadProcessEnv?: boolean } = {},
): BenchModelSettingsResult {
  const fileEnv =
    options.loadFiles === false
      ? {}
      : readEnvFiles(ROOT);
  const processEnv =
    options.loadProcessEnv === false
      ? {}
      : (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const merged: Record<string, unknown> = { ...fileEnv, ...processEnv, ...env };
  const config = resolveAgentConfig({ env: merged });

  let baseUrl = textFrom(merged.PLING_BENCH_BASE_URL) || config.baseUrl;
  const model = textFrom(merged.PLING_BENCH_MODEL) || config.model;
  const apiKey = textFrom(merged.PLING_BENCH_API_KEY) || config.apiKey;
  const proxyTarget = textFrom(merged.VITE_AGENT_PROXY_TARGET);

  if (baseUrl.startsWith("/")) {
    if (!proxyTarget) {
      return {
        ready: false,
        settings: null,
        hint: `基准跑在 Node 里，不能使用相对模型地址 ${baseUrl}；请配置 VITE_AGENT_PROXY_TARGET 或直接填绝对地址。`,
      };
    }
    baseUrl = `${proxyTarget.replace(/\/+$/, "")}${baseUrl.replace(/^\/llm/, "")}`;
  }

  if (!baseUrl) {
    return {
      ready: false,
      settings: null,
      hint: "没有模型地址。复制案例根目录的 .env.example 为 .env.local，填 VITE_AGENT_BASE_URL。",
    };
  }
  if (!model) {
    return {
      ready: false,
      settings: null,
      hint: "没有模型名。在 .env.local 填 VITE_AGENT_MODEL。",
    };
  }
  if (!apiKey) {
    return {
      ready: false,
      settings: null,
      hint: "直连模型需要密钥。在 .env.local 填 VITE_AGENT_API_KEY，或通过 PLING_BENCH_API_KEY 注入。",
    };
  }

  const host = safeHost(baseUrl);
  const provider = textFrom(merged.PLING_BENCH_PROVIDER) || host;
  const version = textFrom(merged.PLING_BENCH_MODEL_VERSION) || undefined;

  return {
    ready: true,
    hint: "",
    settings: {
      provider,
      baseUrl,
      model,
      ...(version ? { version } : {}),
      apiKey,
      temperature: numberFrom(merged.PLING_BENCH_TEMPERATURE, BENCH_MODEL_DEFAULTS.temperature),
      maxTokens: Math.max(1, numberFrom(merged.PLING_BENCH_MAX_TOKENS, BENCH_MODEL_DEFAULTS.maxTokens)),
      maxTurns: Math.max(1, numberFrom(merged.PLING_BENCH_MAX_TURNS, BENCH_MODEL_DEFAULTS.maxTurns)),
      maxToolResultChars: Math.max(
        1_000,
        numberFrom(merged.PLING_BENCH_MAX_TOOL_RESULT_CHARS, BENCH_MODEL_DEFAULTS.maxToolResultChars),
      ),
      timeoutMs: Math.max(0, numberFrom(merged.PLING_BENCH_TIMEOUT_MS, BENCH_MODEL_DEFAULTS.timeoutMs)),
    },
  };
}

/**
 * 只读基准需要的 Vite 环境文件，不 import `vite`。
 *
 * Vitest 的 jsdom 环境与 Node 的 TextEncoder 不是同一个 realm；只要在测试进程里
 * 加载 Vite/esbuild，就会碰到 `instanceof Uint8Array` 断言。这里用一个小解析器，
 * 支持本仓库 `.env.example` 用到的 KEY=value / 引号 / 注释即可。
 */
function readEnvFiles(root: string): Record<string, string> {
  const names = [".env", ".env.local", ".env.development", ".env.development.local"];
  const output: Record<string, string> = {};
  for (const name of names) {
    const path = join(root, name);
    if (!existsSync(path)) continue;
    let source = "";
    try {
      source = readFileSync(path, "utf8");
    } catch {
      continue;
    }
    for (const line of source.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);
      if (!match) continue;
      let value = match[2]!.trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      output[match[1]!] = value;
    }
  }
  return output;
}

function safeHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host || "openai-compatible";
  } catch {
    return "openai-compatible";
  }
}

interface OpenAiUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

interface UsagePayload {
  usage?: OpenAiUsage;
}

/**
 * 建一份非流式、固定采样的模型。`fetch` 被包住只为收集 usage，不改变请求内容。
 *
 * jsdom 与 Node 的 AbortController 不属于同一个 realm；测试环境里像案例 046 的
 * real-model 测试一样摘掉 signal，真实浏览器/Node 运行仍保留取消能力。
 */
export function createBenchModel(settings: BenchModelSettings): { llm: BenchLlm; usage: UsageMeter } {
  const usage = createUsageMeter();
  const realFetch = globalThis.fetch;
  const inJsdom = typeof window !== "undefined";

  const meteredFetch: typeof fetch = async (input, init) => {
    const adjusted = inJsdom && init ? { ...init, signal: undefined } : init;
    const response = await realFetch(input, adjusted);
    const copy = response.clone();
    try {
      const payload = (await copy.json()) as UsagePayload;
      const raw = payload.usage;
      const inputTokens = raw?.prompt_tokens ?? 0;
      const outputTokens = raw?.completion_tokens ?? 0;
      const totalTokens = raw?.total_tokens ?? inputTokens + outputTokens;
      usage.add({
        input: inputTokens,
        output: outputTokens,
        total: totalTokens > 0 ? totalTokens : inputTokens + outputTokens,
      });
    } catch {
      // 有的兼容网关不返回 usage；结果里保留 0，不伪造估算值。
    }
    return response;
  };

  return {
    llm: createOpenAiLlm({
      baseUrl: settings.baseUrl,
      model: settings.model,
      apiKey: settings.apiKey,
      temperature: settings.temperature,
      maxTokens: settings.maxTokens,
      stream: false,
      timeoutMs: settings.timeoutMs,
      fetch: meteredFetch,
    }) as BenchLlm,
    usage,
  };
}

export function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
