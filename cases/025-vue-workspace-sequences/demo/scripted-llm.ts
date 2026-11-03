/**
 * 演示用脚本模型（demo 专用，不属于框架）。
 *
 * 它只做一件事：把一句话映射到一条**流程调用**。S6b-2 要证的是
 * 「复杂控件的序列对模型是 1 个 tool」，不是模型有多聪明 ——
 * 所以每条任务都只发一次 `move_ticket` / `set_due_date` / `upload_attachment` / …。
 */
import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, toolNameOf, type ReplayTurn } from "@plingjs/agent";
import { failNextDayPick } from "../src/data/demo-flags";

export interface DemoTurn {
  label: string;
  keywords: string[];
  turns: ReplayTurn[];
  /** 演示 S6c：第一次流程失败后，读回执里的 runId 自动续跑 */
  resume?: boolean;
  /** 演示 S6c：开始这条任务时，让「选日」故意失败一次 */
  armDayFailure?: boolean;
}

export const tasks: DemoTurn[] = [
  {
    label: "把『导出报表字段缺失』移到处理中（选中 → 放入）",
    keywords: ["移到", "处理中", "t-1002"],
    turns: [
      {
        content: "拖拽的 agent 路径是两步：先选中卡片，再放进目标列。",
        calls: [{ tool: "move_ticket", args: { ticket: "T-1002", column: "doing" } }],
      },
      { content: "已把 T-1002 移到「处理中」——和人工拖拽调用的是同一个 moveTicket。" },
    ],
  },
  {
    label: "归档当前工单（hover 展开更多 → 归档）",
    keywords: ["归档", "更多", "hover"],
    turns: [
      {
        content: "先 hover「更多」，菜单项才会出现。",
        calls: [{ tool: "archive_current" }],
      },
      { content: "已归档，卡片从看板移除。" },
    ],
  },
  {
    label: "把回款日设为 2026-11-30（打开 → 年 → 月 → 日 → 确认）",
    keywords: ["回款", "日期", "11-30"],
    turns: [
      {
        content: "日期选择器是五步：打开 → 年 → 月 → 日 → 确认。",
        calls: [{ tool: "set_due_date", args: { year: "2026", month: "11", day: 30 } }],
      },
      { content: "回款日已设为 2026-11-30。" },
    ],
  },
  {
    label: "回款日 2026-11-30（第一次选日失败，自动续跑）",
    keywords: ["续跑演示", "第一次选日失败"],
    resume: true,
    armDayFailure: true,
    turns: [
      {
        content: "选日会先失败一次；拿到 resume 后从第 4 步继续。",
        calls: [{ tool: "set_due_date", args: { year: "2026", month: "11", day: 30 } }],
      },
      { content: "第 4 步失败了一次，已用 pling_resume_flow 从失败处继续；回款日 2026-11-30 已保存。" },
    ],
  },
  {
    label: "上传附件 invoice.pdf（打开 → 挂上 → 确认）",
    keywords: ["上传", "附件", "invoice"],
    turns: [
      {
        content: "上传走业务注入的 attach_file，不模拟 file input。",
        calls: [{ tool: "upload_attachment", args: { name: "invoice.pdf" } }],
      },
      { content: "附件 invoice.pdf 已上传。" },
    ],
  },
  {
    label: "查看 10 月的金额明细（点图表 → 打开明细）",
    keywords: ["10 月", "图表", "金额", "明细"],
    turns: [
      {
        content: "先点 10 月的柱子，明细按钮才会出现。",
        calls: [{ tool: "inspect_month", args: { month: 10 } }],
      },
      { content: "10 月金额 ¥24100，明细已打开。" },
    ],
  },
  {
    label: "打印当前工单的发票（hover 展开更多 → 打印）",
    keywords: ["打印", "发票"],
    turns: [
      {
        content: "先 hover「更多」，再点打印。",
        calls: [{ tool: "print_current" }],
      },
      { content: "已触发打印（业务侧打印次数 +1）。" },
    ],
  },
  {
    label: "选中 T-1004（只改变当前查看对象）",
    keywords: ["选中", "t-1004"],
    turns: [
      { content: "选中 T-1004。", calls: [{ tool: "select_ticket", args: { ticket: "T-1004" } }] },
      { content: "当前查看 T-1004。" },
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

function lastUserText(messages: readonly LlmMessage[]): string {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

const userCount = (messages: readonly LlmMessage[]): number =>
  messages.filter((message) => message.role === "user").length;

/** 从上一轮工具回执里读出 `error.resume.runId`（有才说明这条流程可以续跑） */
function resumeRunId(messages: readonly LlmMessage[]): string | null {
  const lastTool = [...messages].reverse().find((message) => message.role === "tool");
  if (!lastTool) return null;
  try {
    const payload = JSON.parse(lastTool.content) as { error?: { resume?: { runId?: unknown } } };
    return typeof payload.error?.resume?.runId === "string" ? payload.error.resume.runId : null;
  } catch {
    return null;
  }
}

export function createScriptedLlm(options: { stepDelayMs?: number } = {}): Llm {
  const stepDelayMs = options.stepDelayMs ?? 0;
  let replay = createReplayLlm([]);
  let lastUserCount = 0;
  let calls = 0;
  let task: DemoTurn | null = null;

  return async (messages: LlmMessage[], tools: LlmToolSchema[], call?: LlmCallOptions): Promise<LlmResult> => {
    const count = userCount(messages);
    if (count !== lastUserCount) {
      lastUserCount = count;
      calls = 0;
      task = findTask(lastUserText(messages));
      // 脚本演示「执行中失败 → 续跑」：这条任务开始时先给日历埋一次失败。
      if (task?.armDayFailure) failNextDayPick.value = true;
      replay = createReplayLlm(
        task
          ? task.turns
          : [{ content: `（演示模式只认这些关键词：${tasks.map((item) => item.label).join("；")}）` }],
      );
    }
    calls += 1;
    if (calls > 1 && stepDelayMs > 0) await sleep(stepDelayMs);
    // 失败回执带 resume → 这条脚本自动演示「从第 N 步续跑」。
    // 真实模型不需要脚本：系统提示已经告诉它优先用 pling_resume_flow。
    const runId = task?.resume ? resumeRunId(messages) : null;
    if (runId) {
      return {
        content: "这条流程可以续跑，我从失败那一步继续。",
        toolCalls: [
          {
            id: `resume_${calls}`,
            name: toolNameOf("pling_resume_flow"),
            arguments: JSON.stringify({ runId }),
          },
        ],
      };
    }
    return replay(messages, tools, call);
  };
}
