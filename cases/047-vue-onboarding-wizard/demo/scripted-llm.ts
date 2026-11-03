import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";

export const COMPANY_NAME = "北京晨光科技有限公司";
export const CONTACT_NAME = "王小明";
export const CONTACT_EMAIL = "xiaoming.wang@example.com";
export const CONTACT_PHONE = "13800001234";
export const LICENSE_FILE = "license-2026.pdf";
export const AUTHORIZATION_FILE = "authorization-2026.pdf";

interface DemoTurn {
  label: string;
  keywords: string[];
  turns: ReplayTurn[] | ((state: () => Record<string, unknown>) => ReplayTurn[]);
}

export const tasks: DemoTurn[] = [
  {
    label: "填写企业信息并选择制造业",
    keywords: ["企业信息", "制造业", "填企业"],
    turns: [
      {
        content: "先填企业名称，再展开行业选项。",
        calls: [
          { tool: "company_name", args: { text: COMPANY_NAME } },
          { tool: "industry_open" },
        ],
      },
      {
        content: "行业选项加载好了，选择制造业并填写人数。",
        calls: [
          { tool: "choose_industry@industry:manufacturing" },
          { tool: "employee_count", args: { text: "120" } },
          { tool: "step_next" },
        ],
      },
      { content: "企业信息已完成，现在在第 2 步：联系人。" },
    ],
  },
  {
    label: "自动完成整份供应商入驻申请",
    keywords: ["自动完成", "完成整份", "全部填好", "提交申请"],
    turns: [
      {
        content: "先填企业信息。",
        calls: [
          { tool: "company_name", args: { text: COMPANY_NAME } },
          { tool: "industry_open" },
        ],
      },
      {
        content: "选择行业、填写人数，然后进入联系人。",
        calls: [
          { tool: "choose_industry@industry:manufacturing" },
          { tool: "employee_count", args: { text: "120" } },
          { tool: "step_next" },
        ],
      },
      {
        content: "填写联系人信息。",
        calls: [
          { tool: "contact_name", args: { text: CONTACT_NAME } },
          { tool: "contact_email", args: { text: CONTACT_EMAIL } },
          { tool: "contact_phone", args: { text: CONTACT_PHONE } },
          { tool: "step_next" },
        ],
      },
      {
        content: "上传两份材料，再打开提交前审核。",
        calls: [
          { tool: "upload_license", args: { filename: LICENSE_FILE } },
          { tool: "upload_authorization", args: { filename: AUTHORIZATION_FILE } },
          { tool: "open_review" },
        ],
      },
      { content: "资料齐了，确认提交。", calls: [{ tool: "review_confirm" }] },
      { content: "申请已提交，状态变成审核中。" },
    ],
  },
  {
    label: "把法务审批放到第一位",
    keywords: ["法务", "审批链", "第一位"],
    turns: (state) => {
      const current = state();
      if (current.step !== 3) {
        return [{ content: "请先进入第 3 步（材料与审批链），我才能调整审批顺序。" }];
      }
      if (current.status !== "draft") {
        return [{ content: "申请已经提交，审批链锁定；需要先撤回才能调整。" }];
      }
      return [
        { content: "把法务审核上移一位。", calls: [{ tool: "move_up@approver:legal" }] },
        { content: "法务现在是审批链第一位。" },
      ];
    },
  },
  {
    label: "当前申请是什么状态？",
    keywords: ["什么状态", "当前状态", "进度"],
    turns: (state) => {
      const value = state();
      return [
        {
          content: `当前是${value.status === "submitted" ? "审核中" : "草稿"}，第 ${String(value.step)} 步，${
            value.materialsReady ? "材料已齐" : "材料未齐"
          }，审批链：${Array.isArray(value.approversText) ? value.approversText.join(" → ") : "—"}。`,
        },
      ];
    },
  },
  {
    label: "撤回申请",
    keywords: ["撤回", "撤销"],
    turns: (state) => {
      if (state().status !== "submitted") return [{ content: "当前没有已提交的申请可以撤回。" }];
      return [
        { content: "撤回会恢复为草稿，我先发起确认。", calls: [{ tool: "withdraw_application" }] },
        { content: "申请已撤回，可以继续修改。" },
      ];
    },
  },
  {
    label: "查看审核记录",
    keywords: ["审核记录", "历史记录", "日志"],
    turns: [{ content: "切到审核记录。", calls: [{ tool: "tab_history" }] }, { content: "已切到审核记录。" }],
  },
];

function findTask(text: string): DemoTurn | null {
  const normalized = text.toLowerCase();
  let best: { task: DemoTurn; score: number } | null = null;
  for (const task of tasks) {
    for (const keyword of task.keywords) {
      if (!normalized.includes(keyword.toLowerCase())) continue;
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

export function createScriptedLlm(options: {
  read: () => Record<string, unknown>;
  stepDelayMs?: number;
}): Llm {
  const stepDelayMs = options.stepDelayMs ?? 0;
  let replay = createReplayLlm([]);
  let lastUserCount = 0;
  let calls = 0;

  return async (messages: LlmMessage[], tools: LlmToolSchema[], call?: LlmCallOptions): Promise<LlmResult> => {
    const count = userCount(messages);
    if (count !== lastUserCount) {
      lastUserCount = count;
      calls = 0;
      const task = findTask(lastUserText(messages));
      const script = task ? (typeof task.turns === "function" ? task.turns(options.read) : task.turns) : null;
      replay = createReplayLlm(
        script ?? [{ content: `（演示模式只认这些关键词：${tasks.map((task) => task.label).join("；")}）` }],
      );
    }

    calls += 1;
    if (calls > 1 && stepDelayMs > 0) await sleep(stepDelayMs);
    return replay(messages, tools, call);
  };
}
