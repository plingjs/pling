/**
 * 模型配置 —— **你自己的代码**，不是框架的一部分。
 *
 * 一次会话连哪家模型、用哪个参数、上下文留多大，全在这一个文件里。想改：
 *   1. 改 `.env.local`（推荐，密钥不落代码）。照抄 `.env.example`；
 *   2. 或者直接改下面的默认值。
 *
 * 密钥永远不写进 `.ts`：`.env.local` 被 `.gitignore` 挡着。
 * 这里读到的值在 **dev server 启动时**注入，改完 env 要重启（改这个文件本身走热更新）。
 */

/**
 * 会话的「限额」—— 直接对应 `@pageelf/agent` 的两组参数：
 *   `maxTurns`        → `LoopOptions.maxTurns`
 *   其余四个           → `HistoryOptions`
 *
 * 注意别和 `maxTokens` 混：那个是**单次请求的输出上限**（发给模型的 `max_tokens`），
 * 这里的是**整个对话的上下文预算**。
 */
export interface AgentLimits {
  /** 一次 `send()` 内最多几次模型往返（对话轮数不受它限制） */
  maxTurns: number;
  /** 上下文预算（token，估算法见 `@pageelf/agent` 的 `tokens.ts`） */
  contextTokens: number;
  /** 给模型输出预留的 token，从预算里先扣掉 */
  reserveForOutput: number;
  /** 到「可用预算 × 这个比例」就压缩历史，默认 0.8（不等溢出） */
  compactRatio: number;
  /** 压缩时保留最近几条原文 */
  keepRecent: number;
}

export interface AgentConfig {
  /** OpenAI 兼容接口的根地址，例：`https://api.deepseek.com/v1`；相对路径（`/llm/v1`）走 dev server 代理 */
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
  /** **单次响应**的输出上限（`max_tokens`） */
  maxTokens: number;
  /** 应用自己的角色说明，会追加在框架的操作规则之后；留空 = 只用框架规则 */
  systemPrompt: string;
  /** 流式：模型边生成边显示。有些网关不支持 SSE，那就设成 false 走整体返回 */
  stream: boolean;
  limits: AgentLimits;
}

const DEFAULTS = {
  baseUrl: "https://api.deepseek.com/v1",
  model: "deepseek-chat",
  temperature: 0.3,
  maxTokens: 1024,
  // 只写「这个应用」的角色说明：框架的操作规则会自动追加在前面（见 src/agent/session.ts）。
  // 填了它并不是替换框架规则 —— 说的是「顺便遵守这几条」。
  systemPrompt: "你是「今天要做的事」这个 Todo 应用里的助手。回答用简洁的中文，尽量三句话以内。",
  stream: true,
};

/** 与 `@pageelf/agent` 的 `History` / `loop` 默认值一致：不配置时行为和框架默认完全一样 */
export const DEFAULT_LIMITS: AgentLimits = {
  maxTurns: 10,
  contextTokens: 8192,
  reserveForOutput: 1024,
  compactRatio: 0.8,
  keepRecent: 6,
};

function readText(value: unknown, fallback: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  return raw ? raw : fallback;
}

function readNum(value: unknown, fallback: number): number {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBool(value: unknown, fallback: boolean): boolean {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!raw) return fallback;
  if (["0", "false", "off", "no"].includes(raw)) return false;
  if (["1", "true", "on", "yes"].includes(raw)) return true;
  return fallback;
}

/** 从环境变量读限额（纯函数，测试直接传一个对象就行） */
export function readLimits(env: Partial<Record<string, unknown>> = import.meta.env): AgentLimits {
  return {
    maxTurns: readNum(env.VITE_AGENT_MAX_TURNS, DEFAULT_LIMITS.maxTurns),
    contextTokens: readNum(env.VITE_AGENT_CONTEXT_TOKENS, DEFAULT_LIMITS.contextTokens),
    reserveForOutput: readNum(env.VITE_AGENT_RESERVE_FOR_OUTPUT, DEFAULT_LIMITS.reserveForOutput),
    compactRatio: readNum(env.VITE_AGENT_COMPACT_RATIO, DEFAULT_LIMITS.compactRatio),
    keepRecent: readNum(env.VITE_AGENT_KEEP_RECENT, DEFAULT_LIMITS.keepRecent),
  };
}

const env = import.meta.env;

export const agentConfig: AgentConfig = {
  baseUrl: readText(env.VITE_AGENT_BASE_URL, DEFAULTS.baseUrl),
  model: readText(env.VITE_AGENT_MODEL, DEFAULTS.model),
  apiKey: readText(env.VITE_AGENT_API_KEY, ""),
  temperature: readNum(env.VITE_AGENT_TEMPERATURE, DEFAULTS.temperature),
  maxTokens: readNum(env.VITE_AGENT_MAX_TOKENS, DEFAULTS.maxTokens),
  systemPrompt: readText(env.VITE_AGENT_SYSTEM_PROMPT, DEFAULTS.systemPrompt),
  stream: readBool(env.VITE_AGENT_STREAM, DEFAULTS.stream),
  limits: readLimits(env),
};

export interface ConfigReadiness {
  ready: boolean;
  /** `ready === false` 时：一句话说清缺什么 / 哪里不对、去哪儿改 */
  hint: string;
}

const FIX_HINT =
  "在 cases/013-vue-todo-agent/ 下建一个 .env.local（照抄 .env.example），填好之后重启 dev server。";

/**
 * 限额合不合理 —— 这些值不是「随便填都行」：`compactRatio` 填 5、
 * 或者预留比预算还大，压缩逻辑就会每轮都触发或者干脆算不出水位。
 * 与其跑起来行为诡异，不如在面板上直说哪一项不对。
 */
export function checkLimits(limits: AgentLimits): string[] {
  const problems: string[] = [];
  const integer = (name: string, value: number, min: number): void => {
    if (!Number.isInteger(value) || value < min) {
      problems.push(`${name} 要是不小于 ${min} 的整数（当前 ${value}）`);
    }
  };

  integer("VITE_AGENT_MAX_TURNS", limits.maxTurns, 1);
  integer("VITE_AGENT_CONTEXT_TOKENS", limits.contextTokens, 1024);
  integer("VITE_AGENT_RESERVE_FOR_OUTPUT", limits.reserveForOutput, 0);
  integer("VITE_AGENT_KEEP_RECENT", limits.keepRecent, 0);
  if (!(limits.compactRatio > 0 && limits.compactRatio <= 1)) {
    problems.push(`VITE_AGENT_COMPACT_RATIO 要在 (0, 1] 之间（当前 ${limits.compactRatio}）`);
  }
  const usable = limits.contextTokens - limits.reserveForOutput;
  if (usable < 1024) {
    problems.push(`VITE_AGENT_CONTEXT_TOKENS 减 VITE_AGENT_RESERVE_FOR_OUTPUT 至少要留 1024（当前 ${usable}），否则历史一上来就被压缩`);
  }
  return problems;
}

/** 压缩水位：估算 token 超过它，就在下一轮开头压缩历史 */
export function compactAt(limits: AgentLimits): number {
  return Math.floor((limits.contextTokens - limits.reserveForOutput) * limits.compactRatio);
}

/** 生效的限额，一句话（面板上挂着，方便一眼看到「现在是什么水位」） */
export function describeLimits(limits: AgentLimits): string {
  return [
    `上下文 ${limits.contextTokens}`,
    `预留输出 ${limits.reserveForOutput}`,
    `约 ${compactAt(limits)} 起压缩`,
    `压缩后留 ${limits.keepRecent} 条`,
    `每次最多 ${limits.maxTurns} 轮`,
  ].join(" · ");
}

/**
 * 配置能不能用 —— **不静默失败**：缺东西时把「缺什么、怎么补」原样交出来，
 * 面板上直接显示，不给一个看不懂的 401。
 *
 * 走相对路径（`/llm/v1`）时不需要 apiKey：请求先到 dev server 再转发，
 * 密钥留在服务端。这正是将来的薄 Node 层形态。
 */
export function describeAgentConfig(config: AgentConfig = agentConfig): ConfigReadiness {
  if (!config.baseUrl) return { ready: false, hint: `没有配置模型地址（VITE_AGENT_BASE_URL）。${FIX_HINT}` };
  if (!config.model) return { ready: false, hint: `没有配置模型名（VITE_AGENT_MODEL）。${FIX_HINT}` };
  const remote = /^https?:\/\//i.test(config.baseUrl);
  if (remote && !config.apiKey) {
    return { ready: false, hint: `直连 ${config.baseUrl} 需要 apiKey，但 VITE_AGENT_API_KEY 是空的。${FIX_HINT}` };
  }
  const problems = checkLimits(config.limits);
  if (problems.length) return { ready: false, hint: `限额配置有问题：${problems.join("；")}。${FIX_HINT}` };
  return { ready: true, hint: "" };
}
