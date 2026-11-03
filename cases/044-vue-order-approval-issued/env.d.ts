/// <reference types="vite/client" />

// 模型配置读的就是这些变量（见 .env.example）。
interface ImportMetaEnv {
  readonly VITE_AGENT_BASE_URL?: string;
  readonly VITE_AGENT_MODEL?: string;
  readonly VITE_AGENT_API_KEY?: string;
  readonly VITE_AGENT_TEMPERATURE?: string;
  readonly VITE_AGENT_MAX_TOKENS?: string;
  readonly VITE_AGENT_STREAM?: string;
  readonly VITE_AGENT_MAX_TURNS?: string;
  readonly VITE_AGENT_CONTEXT_TOKENS?: string;
  readonly VITE_AGENT_RESERVE_FOR_OUTPUT?: string;
  readonly VITE_AGENT_COMPACT_RATIO?: string;
  readonly VITE_AGENT_KEEP_RECENT?: string;
  readonly VITE_AGENT_SYSTEM_PROMPT?: string;
  readonly VITE_AGENT_DEFAULT_APPROVAL?: string;
  readonly VITE_AGENT_PROXY_TARGET?: string;
  readonly VITE_PLING_BRIDGE_URL?: string;
  readonly VITE_PLING_BRIDGE_TOKEN?: string;
  readonly VITE_PLING_APPROVAL_PROXY_TARGET?: string;
}
