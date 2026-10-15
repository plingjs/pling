import type { ActionView, LlmToolSchema } from "@pageelf/core";

/**
 * 模型协议层：把页面的 **action id** 翻译成模型能用的 **function name**。
 *
 * 为什么需要这一层：页面上好用的 id 往往带结构，例如 `approve@order:SO-1001`、
 * `remove@row:t3`。而 OpenAI function name 只接受 `[a-zA-Z0-9_-]` 且 ≤64 字符，
 * 直接拿 id 当 name 会被服务端 400 拒绝。
 *
 * 约定：
 *   - 给模型的 name 是「合法化 + 去重」的派生名，**只用于协议**；
 *   - 审计、确认文案、错误信息里一律用原始 id（人看得懂的那个）；
 *   - 派生只在注册期做一次，同一份快照内稳定；冲突时加 `_2` `_3` 后缀。
 */

const MAX_NAME_LENGTH = 64;

export function toolNameOf(id: string): string {
  let name = id.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!/^[a-zA-Z]/.test(name)) name = `t_${name}`;
  return name.slice(0, MAX_NAME_LENGTH);
}

export interface ToolProtocol {
  tools: LlmToolSchema[];
  /** 模型给的 name → 页面原始 id */
  nameToId: Map<string, string>;
  /** 页面原始 id → 给模型的 name */
  idToName: Map<string, string>;
}

export function buildProtocol(actions: readonly ActionView[]): ToolProtocol {
  const nameToId = new Map<string, string>();
  const idToName = new Map<string, string>();
  const tools: LlmToolSchema[] = [];

  for (const action of actions) {
    if (idToName.has(action.id)) continue;

    const base = toolNameOf(action.id);
    let name = base;
    let suffix = 2;
    while (nameToId.has(name)) {
      const tag = `_${suffix++}`;
      name = `${base.slice(0, MAX_NAME_LENGTH - tag.length)}${tag}`;
    }

    nameToId.set(name, action.id);
    idToName.set(action.id, name);
    tools.push({
      type: "function",
      function: {
        name,
        description: describe(action),
        parameters: action.params,
      },
    });
  }

  return { tools, nameToId, idToName };
}

/**
 * 描述里带上原语 / 风险 / 保真度：
 * 模型据此判断「这个动作是读还是写」「点了会不会真生效」（low = 只是 DOM 模拟，效果未验证）。
 */
export function describe(action: ActionView): string {
  const parts = [`原语: ${action.primitive}`, `风险: ${action.kind}`];
  if (action.fidelity !== "high") parts.push(`保真度: ${action.fidelity}`);
  if (action.scope) parts.push(`区域: ${action.scope}`);
  return `${action.description}（${parts.join(" / ")}）`;
}
