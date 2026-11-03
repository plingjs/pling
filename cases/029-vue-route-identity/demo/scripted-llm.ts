/**
 * 演示脚本模型：不联网、不花钱。
 *
 * 真模型看到的是同一份页面身份段；这里把「列表 → 详情 → 改状态 → 返回」
 * 录成固定脚本，方便在没有模型配置时直接看跨页闭环。
 */
import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";

interface DemoTask {
  label: string;
  keywords: string[];
  turns: ReplayTurn[];
}

const tasks: DemoTask[] = [
  {
    label: "打开 SO-1002，标记已发货，再返回列表",
    keywords: ["SO-1002", "已发货", "返回列表", "标记"],
    turns: [
      { content: "先打开 SO-1002 的详情。", calls: [{ tool: "open@order:SO-1002" }] },
      {
        content: "当前在订单详情页，路由参数是 SO-1002；把状态改为已发货。",
        calls: [{ tool: "set_status@shipped" }],
      },
      { content: "状态已改，返回列表。", calls: [{ tool: "back_to_orders" }] },
      { content: "SO-1002 已标记为已发货，并回到了订单列表。" },
    ],
  },
  {
    label: "打开 SO-1003 的详情",
    keywords: ["SO-1003", "查看", "详情"],
    turns: [
      { content: "打开 SO-1003 的详情页。", calls: [{ tool: "open@order:SO-1003" }] },
      { content: "已打开 SO-1003 的详情页，当前状态是已发货。" },
    ],
  },
  {
    label: "查看 SO-1001 后返回列表",
    keywords: ["SO-1001", "返回"],
    turns: [
      { content: "打开 SO-1001 的详情。", calls: [{ tool: "open@order:SO-1001" }] },
      { content: "看完后返回列表。", calls: [{ tool: "back_to_orders" }] },
      { content: "已返回订单列表。" },
    ],
  },
];

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function lastUserText(messages: readonly LlmMessage[]): string {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

function pickTask(text: string): DemoTask | null {
  const normalized = text.toLowerCase();
  let best: { task: DemoTask; score: number } | null = null;
  for (const task of tasks) {
    for (const keyword of task.keywords) {
      if (!normalized.includes(keyword.toLowerCase())) continue;
      if (!best || keyword.length > best.score) best = { task, score: keyword.length };
    }
  }
  return best?.task ?? null;
}

export function createScriptedLlm(): Llm {
  let replay = createReplayLlm([]);
  let lastUserCount = 0;
  let calls = 0;

  return async (messages: LlmMessage[], tools: LlmToolSchema[], call?: LlmCallOptions): Promise<LlmResult> => {
    const userCount = messages.filter((message) => message.role === "user").length;
    if (userCount !== lastUserCount) {
      lastUserCount = userCount;
      calls = 0;
      const task = pickTask(lastUserText(messages));
      replay = createReplayLlm(
        task ? task.turns : [{ content: `（演示模式只认这些任务：${tasks.map((item) => item.label).join("；")}）` }],
      );
    }
    calls += 1;
    if (calls > 1) await sleep(450);
    return replay(messages, tools, call);
  };
}
