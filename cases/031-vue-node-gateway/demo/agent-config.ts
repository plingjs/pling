/** 浏览器侧的模型配置：只有路径与模型名，没有密钥。 */
export function gatewayAgentConfig(env: Record<string, string | undefined>) {
  return {
    baseUrl: "/api/llm/v1",
    model: env.VITE_AGENT_MODEL || "deepseek-chat",
    apiKey: "",
  };
}
