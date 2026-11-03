import { BridgeError } from "./bridge.mjs";

const TOOLS = [
  {
    name: "pling_surface_describe",
    description:
      "读取当前业务页面的 Agent Surface：可用能力、输入 schema、记录、筛选状态与页面反馈。首次进入、或页面出现新区域 / 弹窗 / 筛选变化时调用；普通 invoke 已返回 after 增量，不要为验证同一步重复 describe。重复 describe 默认只回能力增量（capabilitiesUnchanged 表示清单未变），需要完整清单时传 full:true。默认只返回一页记录；需要更多时用 offset / limit 翻页，或用 record 精读指定 id。",
    inputSchema: {
      type: "object",
      properties: {
        record: {
          anyOf: [{ type: "string" }, { type: "array", items: { type: "string" }, maxItems: 20 }],
          description: "只看指定记录 id（1 条或最多 20 条）",
        },
        offset: { type: "integer", minimum: 0, description: "记录窗口起点" },
        limit: { type: "integer", minimum: 0, maximum: 100, description: "本页最多返回多少条记录" },
        full: { type: "boolean", description: "重新返回完整能力清单；通常不需要" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "pling_surface_invoke",
    description:
      "调用页面 describe 返回的某个能力。成功回执里的 changed 是变更证据；after 会补上本次新增能力、变化记录和状态，不必再 describe 验证。若结果 state=pending_approval，说明已向用户申请确认；不要假装已批准，让用户回到已打开的业务页面完成确认，并稍后用 pling_surface_approval_status 查询。",
    inputSchema: {
      type: "object",
      properties: {
        capability: { type: "string", description: "能力 id，例如 review_confirm 或 choose_industry@industry" },
        input: { type: "object", description: "能力参数；折叠动作通常用 record 指定行 id", additionalProperties: true },
      },
      required: ["capability"],
      additionalProperties: false,
    },
  },
  {
    name: "pling_surface_approval_status",
    description:
      "查询一次 Surface 调用的状态。pending_approval 表示等待用户在业务页面确认；done 表示已有真实执行结果。Agent 不能从这里批准。",
    inputSchema: {
      type: "object",
      properties: {
        requestId: { type: "string", description: "pling_surface_invoke 返回的 requestId" },
      },
      required: ["requestId"],
      additionalProperties: false,
    },
  },
];

// 机器对机器：紧凑 JSON 比缩进 JSON 少一大截重复空白，模型解析没有差别。
const text = (value) => ({ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) });
const errorText = (message) => ({ content: [text(message)], isError: true });

export function createMcpHandler({ bridge, serverVersion = "0.1.0" }) {
  let capabilitiesSeen = false;
  const callTool = async (name, args) => {
    if (name === "pling_surface_describe") {
      try {
        const { full, ...input } = args;
        if (!full && capabilitiesSeen) input.capabilities = "changed";
        const description = await bridge.describe(input);
        if (Array.isArray(description.capabilities) && description.capabilities.length > 0) {
          capabilitiesSeen = true;
        }
        return { content: [text(description)] };
      } catch (error) {
        return errorText(toMessage(error));
      }
    }

    if (name === "pling_surface_invoke") {
      try {
        if (typeof args.capability !== "string" || !args.capability.trim()) {
          return errorText("INVALID_REQUEST: capability 必须是非空字符串");
        }
        if (args.input !== undefined && (typeof args.input !== "object" || args.input === null || Array.isArray(args.input))) {
          return errorText("INVALID_REQUEST: input 必须是对象");
        }
        const result = await bridge.invoke(args.capability, args.input ?? {});
        if (result.state === "pending_approval") {
          return {
            content: [
              text(
                `等待用户确认：${result.approval.description}\n` +
                  `reviewUrl: ${result.approval.reviewUrl}\n` +
                  `requestId: ${result.requestId}\n\n` +
                  "请让用户回到已经打开的业务页面完成确认（不要另开标签页，否则会替换页面连接）；" +
                  "不要声称已经批准。用户处理后调用 pling_surface_approval_status 查询真实结果。",
              ),
            ],
          };
        }
        return { content: [text(result.response)] };
      } catch (error) {
        return errorText(toMessage(error));
      }
    }

    if (name === "pling_surface_approval_status") {
      if (typeof args.requestId !== "string" || !args.requestId.trim()) {
        return errorText("INVALID_REQUEST: requestId 必须是非空字符串");
      }
      return { content: [text(bridge.status(args.requestId))] };
    }

    return errorText(`未知工具：${name}`);
  };

  return {
    async handle(method, params = {}) {
      if (method === "initialize") {
        return {
          protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : "2024-11-05",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "pling-surface", version: serverVersion },
          instructions:
            "Pling Surface 让外部 Agent 调用业务页面声明的能力。先 describe；invoke 返回 pending_approval 时必须让用户在业务页面确认，绝不能自己批准。",
        };
      }
      if (method === "ping") return {};
      if (method === "tools/list") return { tools: TOOLS };
      if (method === "tools/call") {
        const name = typeof params.name === "string" ? params.name : "";
        const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
        return callTool(name, args);
      }
      throw new BridgeError("METHOD_NOT_FOUND", `不支持的 MCP 方法：${method}`);
    },
  };
}

function toMessage(error) {
  if (error instanceof BridgeError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}
