/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AGENT_BASE_URL?: string;
  readonly VITE_AGENT_MODEL?: string;
  readonly VITE_AGENT_API_KEY?: string;
  readonly VITE_AGENT_SYSTEM_PROMPT?: string;
  readonly VITE_AGENT_PROXY_TARGET?: string;
}
