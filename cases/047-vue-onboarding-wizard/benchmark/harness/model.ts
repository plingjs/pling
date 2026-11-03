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

/** 从 Vite 环境文件 + 进程环境读模型条件；基准不继承应用自己的 temperature / prompt。 */
export function readBenchModelSettings(
  env: Record<string, unknown> = {},
  options: { loadFiles?: boolean; loadProcessEnv?: boolean } = {},
): BenchModelSettingsResult {
  const fileEnv = options.loadFiles === false ? {} : readEnvFiles(ROOT);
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
    return { ready: false, settings: null, hint: "没有模型名。在 .env.local 填 VITE_AGENT_MODEL。" };
  }
  if (!apiKey) {
    return {
      ready: false,
      settings: null,
      hint: "直连模型需要密钥。在 .env.local 填 VITE_AGENT_API_KEY，或通过 PLING_BENCH_API_KEY 注入。",
    };
  }

  const host = safeHost(baseUrl);
  return {
    ready: true,
    hint: "",
    settings: {
      provider: textFrom(merged.PLING_BENCH_PROVIDER) || host,
      baseUrl,
      model,
      ...(textFrom(merged.PLING_BENCH_MODEL_VERSION) ? { version: textFrom(merged.PLING_BENCH_MODEL_VERSION) } : {}),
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
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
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

/** 非流式、固定采样；只包 fetch 收集 usage，不改变请求内容。 */
export function createBenchModel(settings: BenchModelSettings): { llm: BenchLlm; usage: UsageMeter } {
  const usage = createUsageMeter();
  const realFetch = globalThis.fetch;
  const inJsdom = typeof window !== "undefined";

  const meteredFetch: typeof fetch = async (input, init) => {
    const adjusted = inJsdom && init ? { ...init, signal: undefined } : init;
    const response = await realFetch(input, adjusted);
    const copy = response.clone();
    try {
      const payload = (await copy.json()) as { usage?: OpenAiUsage };
      const raw = payload.usage;
      const inputTokens = raw?.prompt_tokens ?? 0;
      const outputTokens = raw?.completion_tokens ?? 0;
      const totalTokens = raw?.total_tokens ?? inputTokens + outputTokens;
      usage.add({ input: inputTokens, output: outputTokens, total: totalTokens > 0 ? totalTokens : inputTokens + outputTokens });
    } catch {
      // 兼容网关可能不返回 usage；结果里保留 0，不伪造估算值。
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
