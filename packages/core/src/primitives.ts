import { ActionError } from "./errors";
import type { JsonSchema, Primitive } from "./types";

/** 每个原语的参数形状（喂给模型）。绑定的 params 可在此基础上补充。 */
export const PRIMITIVE_PARAMS: Record<Primitive, JsonSchema> = {
  click: { type: "object", properties: {}, required: [] },
  type: {
    type: "object",
    properties: { text: { type: "string", description: "要输入的文本" } },
    required: ["text"],
  },
  select: {
    type: "object",
    properties: { value: { type: "string", description: "要选择的选项值" } },
    required: ["value"],
  },
  scroll: {
    type: "object",
    properties: {
      to: {
        type: "string",
        enum: ["top", "bottom", "element"],
        description: "滚动目标，默认 element（滚到该元素）",
      },
    },
    required: [],
  },
  navigate: { type: "object", properties: {}, required: [] },
  press: {
    type: "object",
    properties: { key: { type: "string", description: "按键名，如 Enter / Escape / Tab" } },
    required: ["key"],
  },
};

/** 合并原语基础形状 + 绑定额外约束 */
export function mergeParams(primitive: Primitive, extra?: JsonSchema): JsonSchema {
  const base = PRIMITIVE_PARAMS[primitive];
  if (!extra) return base;
  return {
    type: "object",
    properties: { ...base.properties, ...extra.properties },
    required: [...new Set([...(base.required ?? []), ...(extra.required ?? [])])],
  };
}

/** 按原语 schema 做最小校验（缺必填参数 → INVALID_PARAMS） */
export function validateArgs(primitive: Primitive, args: Record<string, unknown>): void {
  const schema = PRIMITIVE_PARAMS[primitive];
  for (const key of schema.required ?? []) {
    if (args[key] === undefined) {
      throw new ActionError("INVALID_PARAMS", `缺少必填参数: ${key}`);
    }
  }
}
