import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";

export interface DemoTurn {
  label: string;
  keywords: string[];
  turns: ReplayTurn[];
}

export const tasks: DemoTurn[] = [
  {
    label: "勾掉猫粮（直接执行）",
    keywords: ["勾", "猫粮"],
    turns: [
      { content: "这条是可逆的小动作，直接做。", calls: [{ tool: "toggle@t4" }] },
      { content: "已勾选「给猫买猫粮」。" },
    ],
  },
  {
    label: "全部完成（首次确认）",
    keywords: ["全部", "所有"],
    turns: [
      { content: "这会一次改整张列表，先问一次。", calls: [{ tool: "toggle_all" }] },
      { content: "已经按你的确认处理完整张列表。" },
    ],
  },
  {
    label: "编辑牙医（保存时确认）",
    keywords: ["编辑", "牙医", "改"],
    turns: [
      { content: "先进入编辑态。", calls: [{ tool: "start_edit@t5" }] },
      {
        content: "填入新内容。",
        calls: [{ tool: "edit_text@t5", args: { text: "预约牙医（改到下周三）" } }],
      },
      { content: "保存会改业务文本，先确认。", calls: [{ tool: "save_edit@t5" }] },
      { content: "已保存「预约牙医（改到下周三）」。" },
    ],
  },
  {
    label: "删除猫粮（每次确认）",
    keywords: ["删除", "移除"],
    turns: [
      { content: "删除不可逆，必须每次都确认。", calls: [{ tool: "remove@t4" }] },
      { content: "已删除「给猫买猫粮」。" },
    ],
  },
];

export function findTask(text: string): DemoTurn | null {
  const normalized = text.toLowerCase();
  let best: { task: DemoTurn; score: number } | null = null;
  for (const task of tasks) {
    for (const keyword of task.keywords) {
      if (!normalized.includes(keyword)) continue;
      if (!best || keyword.length > best.score) best = { task, score: keyword.length };
    }
  }
  return best?.task ?? null;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const userCount = (messages: readonly LlmMessage[]): number =>
  messages.filter((message) => message.role === "user").length;
const lastUserText = (messages: readonly LlmMessage[]): string =>
  [...messages].reverse().find((message) => message.role === "user")?.content ?? "";

/** 不联网、不花钱的脚本模型：只用于让 demo 的审批档位可重复观察。 */
export function createScriptedLlm(options: { stepDelayMs?: number } = {}): Llm {
  const stepDelayMs = options.stepDelayMs ?? 180;
  let replay = createReplayLlm([]);
  let lastUserCount = 0;
  let calls = 0;

  return async (messages: LlmMessage[], tools: LlmToolSchema[], call?: LlmCallOptions): Promise<LlmResult> => {
    const count = userCount(messages);
    if (count !== lastUserCount) {
      lastUserCount = count;
      calls = 0;
      const task = findTask(lastUserText(messages));
      replay = createReplayLlm(
        task
          ? task.turns
          : [{ content: `演示模式只认这几个任务：${tasks.map((item) => item.label).join("；")}` }],
      );
    }

    calls += 1;
    if (calls > 1 && stepDelayMs > 0) await sleep(stepDelayMs);
    return replay(messages, tools, call);
  };
}
