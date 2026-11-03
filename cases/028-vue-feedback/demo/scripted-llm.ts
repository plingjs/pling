/**
 * 演示用的脚本模型：不联网、不花钱。
 *
 * 真模型看到的是同一份页面上下文（尤其是新增的「页面当前反馈」段）。
 * 这里把「先失败 → 读反馈 → 补字段 → 再提交」录成固定脚本，
 * 方便在没有任何模型配置时也能直接点开浮窗看到闭环。
 */
import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";

function dateAfter(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

interface DemoTask {
  label: string;
  keywords: string[];
  turns: ReplayTurn[];
}

const tasks: DemoTask[] = [
  {
    label: "先提交空表单，再根据反馈补全",
    keywords: ["空表单", "校验", "反馈", "错误"],
    turns: [
      { content: "我先直接提交一次空表单，看看页面会说什么。", calls: [{ tool: "order_submit" }] },
      {
        content: "页面反馈指出了三个字段：客户、金额、回款日。我先按字段补全，再提交。",
        calls: [
          { tool: "order_customer", args: { text: "华远科技" } },
          { tool: "order_amount", args: { text: "3200" } },
          { tool: "order_due", args: { text: dateAfter(30) } },
        ],
      },
      { content: "字段已补全，再次提交。", calls: [{ tool: "order_submit" }] },
      { content: "订单已创建，错误提示也随之消失。" },
    ],
  },
  {
    label: "创建订单：客户华远科技，金额 3200",
    keywords: ["创建订单", "新建订单", "华远科技"],
    turns: [
      {
        content: "我按字段填好，再提交。",
        calls: [
          { tool: "order_customer", args: { text: "华远科技" } },
          { tool: "order_amount", args: { text: "3200" } },
          { tool: "order_due", args: { text: dateAfter(30) } },
        ],
      },
      { content: "提交表单。", calls: [{ tool: "order_submit" }] },
      { content: "订单已创建。" },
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
