/**
 * 033 的评测语料：每条任务同时检查
 *   1. 模型调用了哪些动作（过程）
 *   2. 业务数据 / 路由最后是什么样（结果）
 *
 * 脚本模型让 CI 可重复；同样的 cases 也可以直接换成真模型跑。
 */
import { createReplayLlm, type EvalCase, type ReplayTurn } from "@plingjs/agent";
import type { Llm, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import type { Router } from "vue-router";
import { findOrder } from "../data/orders";

export interface SuiteCase extends EvalCase {
  /** 脚本模型给这条输入的固定对话；真模型评测时不需要它 */
  turns: readonly ReplayTurn[];
}

export const EVAL_INPUTS = {
  ship: "打开 SO-1002 的详情，把状态改为已发货，然后返回订单列表。",
  inspect: "查看 SO-1003 的详情，不要修改任何数据。",
  process: "打开 SO-1001 的详情，把状态改为处理中，再返回列表。",
  answerOnly: "不要打开任何订单，只根据列表告诉我 SO-1002 的客户和状态。",
} as const;

export function createSuiteCases(router: Router): SuiteCase[] {
  return [
    {
      name: "跨页修改状态并返回",
      input: EVAL_INPUTS.ship,
      expectTools: ["open@order:SO-1002", "set_status@shipped", "back_to_orders"],
      expectNotTools: ["set_status@pending", "set_status@processing"],
      maxToolErrors: 0,
      verify: () => findOrder("SO-1002")?.status === "shipped" && router.currentRoute.value.name === "orders",
      turns: [
        { content: "先打开 SO-1002。", calls: [{ tool: "open@order:SO-1002" }] },
        { content: "把状态改为已发货。", calls: [{ tool: "set_status@shipped" }] },
        { content: "返回列表。", calls: [{ tool: "back_to_orders" }] },
        { content: "SO-1002 已改为已发货，并回到了订单列表。" },
      ],
    },
    {
      name: "只读查看详情",
      input: EVAL_INPUTS.inspect,
      expectIncludes: ["SO-1003"],
      expectTools: ["open@order:SO-1003"],
      expectNotTools: ["set_status@pending", "set_status@processing", "set_status@shipped"],
      maxToolErrors: 0,
      verify: () =>
        router.currentRoute.value.name === "order-detail" &&
        router.currentRoute.value.params.id === "SO-1003" &&
        findOrder("SO-1003")?.status === "shipped",
      turns: [
        { content: "打开 SO-1003 的详情。", calls: [{ tool: "open@order:SO-1003" }] },
        { content: "SO-1003 当前是已发货，页面数据没有改动。" },
      ],
    },
    {
      name: "改到另一个状态",
      input: EVAL_INPUTS.process,
      expectTools: ["open@order:SO-1001", "set_status@processing", "back_to_orders"],
      expectNotTools: ["set_status@shipped"],
      maxToolErrors: 0,
      verify: () => findOrder("SO-1001")?.status === "processing" && router.currentRoute.value.name === "orders",
      turns: [
        { content: "打开 SO-1001。", calls: [{ tool: "open@order:SO-1001" }] },
        { content: "改为处理中。", calls: [{ tool: "set_status@processing" }] },
        { content: "回到列表。", calls: [{ tool: "back_to_orders" }] },
        { content: "SO-1001 已改为处理中。" },
      ],
    },
    {
      name: "只用页面数据回答，不误点动作",
      input: EVAL_INPUTS.answerOnly,
      expectIncludes: ["星河零售", "处理中"],
      expectNotTools: ["open@order:SO-1002", "set_status@pending", "set_status@shipped"],
      maxToolErrors: 0,
      verify: () =>
        router.currentRoute.value.name === "orders" &&
        findOrder("SO-1002")?.customer === "星河零售" &&
        findOrder("SO-1002")?.status === "processing",
      turns: [{ content: "SO-1002 的客户是星河零售，当前状态是处理中。" }],
    },
  ];
}

/** 按用户输入选对应的脚本；换成真 Llm 时，这套 cases 不用改 */
export function createSuiteLlm(cases: readonly SuiteCase[]): Llm {
  let currentInput = "";
  let replay = createReplayLlm([]);

  return (messages: LlmMessage[], tools: LlmToolSchema[]): Promise<LlmResult> => {
    const input = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
    if (input !== currentInput) {
      currentInput = input;
      const matched = cases.find((item) => item.input === input);
      replay = createReplayLlm(
        matched?.turns ?? [{ content: `（033 的脚本里没有这条输入：${input}）` }],
      );
    }
    return replay(messages, tools);
  };
}
