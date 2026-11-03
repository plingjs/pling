/**
 * 演示用的**脚本模型**（demo 专用，不属于框架，也不属于业务）。
 *
 * 为什么需要它：这个案例要验证的是「框架的感知能力」，不是模型的能力。脚本模型把
 * 「模型该说什么」录成固定脚本 → 不联网、不花钱、每次点都一样，谁都能复现。
 * 真模型（M2）接上以后，**整个文件可以删掉**，把 `<AgentDock>` 的 `:llm` 传参去掉即可。
 *
 * 它做三件事：
 *   1. 认出用户这句话对应哪个任务（关键词匹配 —— 脚本模型读不懂语义）；
 *   2. 把这句话里的目标替换进写死的脚本（订单号、备注文本，见 `replay-args.ts`）；
 *   3. 每次模型调用之前停一下，让演示看起来像有人在操作（跨轮的「思考时间」）。
 */
import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";
import { DEFAULT_NOTE, applyInput } from "./replay-args";

export interface DemoTurn {
  label: string;
  keywords: string[];
  /** 固定脚本，或按「此刻的状态」现场生成（状态暴露的直接用法） */
  turns: ReplayTurn[] | ((read: StateReader) => ReplayTurn[]);
}

/** 读一眼「模型此刻看到的状态」—— 见文件末尾 `createScriptedLlm` 的说明 */
type StateReader = () => Record<string, unknown>;

/**
 * 回到「全量、未搜索」的基线。
 *
 * 009 里每个动列表的任务都得先来这一步 —— 当时模型看不到筛选 / 搜索的当前值，
 * 只会一路朝「更小」的方向找（实测：先筛「待审批」再找 SO-1003 → 0 行 → ACTION_NOT_FOUND）。
 *
 * 010 有了状态暴露，「要不要清」这件事**可以从状态里读出来**（见下面的「确保列表是未筛选状态」任务），
 * 不必再无脑重置。这里的固定任务保留重置，是为了让「搜索某个订单」这类目标先回到可预期的基线。
 */
export const RESET_LIST: ReplayTurn = {
  content: "先把筛选和搜索清掉，回到全量列表。",
  calls: [
    { tool: "set_status", args: { value: "all" } },
    { tool: "search_query", args: { text: "" } },
    { tool: "search_enter", args: { key: "Enter" } },
  ],
};

/** 脚本任务：每条都是「人平时会怎么让助手做」的一句话 */
export const tasks: DemoTurn[] = [
  {
    label: "把订单按金额从低到高排序",
    keywords: ["排序", "金额", "从低到高"],
    turns: [
      { content: "好，我来切换排序。", calls: [{ tool: "toggle_sort" }] },
      { content: "排序已切换。" },
    ],
  },
  {
    label: "搜索订单 SO-1005",
    // 只用「动作词」当关键词：实体词（so-）会让「删除订单 SO-1001」被误判成搜索
    keywords: ["搜索", "查找", "找一下"],
    turns: [
      RESET_LIST,
      {
        content: "先输入关键词，再按回车。",
        calls: [{ tool: "search_query", args: { text: "SO-1005" } }, { tool: "search_enter", args: { key: "Enter" } }],
      },
      { content: "搜索完成。" },
    ],
  },
  {
    label: "只看待审批的订单",
    keywords: ["待审批", "筛选", "状态", "只看"],
    turns: [
      RESET_LIST,
      { content: "切换到「待审批」。", calls: [{ tool: "set_status", args: { value: "pending" } }] },
      { content: "已按状态筛选为「待审批」。" },
    ],
  },
  {
    label: "审批列表里的 SO-1003",
    keywords: ["审批", "通过"],
    turns: [
      RESET_LIST,
      // 行内动作只会暴露给「此刻可见」的行。SO-1003 默认在视口之外，
      // 所以先搜索把它带进来 —— 这正是框架希望的收敛方式（搜索比逐行滚动便宜）。
      {
        content: "SO-1003 现在不在可见区，我先把它搜出来。",
        calls: [{ tool: "search_query", args: { text: "SO-1003" } }, { tool: "search_enter", args: { key: "Enter" } }],
      },
      { content: "找到它了，发起审批。", calls: [{ tool: "approve@order:SO-1003" }] },
      { content: "审批完成。" },
    ],
  },
  {
    label: "删除 SO-1001（危险操作）",
    keywords: ["删除", "移除", "危险"],
    turns: [
      RESET_LIST,
      {
        content: "SO-1001 现在不在可见区，我先把它搜出来。",
        calls: [{ tool: "search_query", args: { text: "SO-1001" } }, { tool: "search_enter", args: { key: "Enter" } }],
      },
      { content: "删除不可逆，我先发起确认。", calls: [{ tool: "remove@order:SO-1001" }] },
      { content: "处理结束：订单已从列表移除。" },
    ],
  },
  {
    label: "导出一份报表",
    keywords: ["导出", "报表"],
    turns: [
      { content: "导出报表。", calls: [{ tool: "export_report" }] },
      { content: "已触发导出（这个动作保真度较低，效果以业务侧审计为准）。" },
    ],
  },
  {
    label: "编辑 SO-1002 的备注（弹窗）",
    keywords: ["编辑", "备注", "弹窗"],
    turns: [
      RESET_LIST,
      {
        content: "SO-1002 不在可见区，我先把它搜出来。",
        calls: [{ tool: "search_query", args: { text: "SO-1002" } }, { tool: "search_enter", args: { key: "Enter" } }],
      },
      // 打开弹窗之后，下面这两步都发生在弹窗**内部**：
      // 此刻底下的行内动作、甚至顶部的搜索和筛选，都已经不可用了（被 inert 盖住）。
      { content: "打开编辑弹窗。", calls: [{ tool: "edit@order:SO-1002" }] },
      // 填和保存**分成两轮**：真实的人（和真模型）也会先填、看一眼，再保存；
      // 挤在同一批里，弹窗会「唰」地开完又关掉，人根本看不清发生了什么。
      { content: "填上备注。", calls: [{ tool: "dialog_note", args: { text: DEFAULT_NOTE } }] },
      { content: "保存并关闭弹窗。", calls: [{ tool: "dialog_save" }] },
      { content: "备注已保存，弹窗已关闭。" },
    ],
  },
  {
    label: "重置回全量列表",
    keywords: ["重置", "清空", "清掉", "回到全部"],
    turns: [RESET_LIST, { content: "已回到全量列表。" }],
  },
  {
    label: "确保列表是未筛选状态",
    keywords: ["确保", "未筛选"],
    // 状态驱动决策：干净就什么都不做（0 个动作），脏了才清。
    // 没有状态暴露时，「要不要清」只能靠盲猜或一律重置 —— 白花动作，还可能把用户刚筛好的条件清掉。
    turns: (read) => {
      const { status, query } = read();
      const clean = status === "all" && !query;
      return clean
        ? [{ content: "列表已经是未筛选状态（全部状态、没有搜索词），无需操作。" }]
        : [RESET_LIST, { content: "刚才列表被筛过，我已经把筛选和搜索词清掉了。" }];
    },
  },
  {
    label: "当前列表是什么状态？",
    keywords: ["什么状态", "当前状态"],
    turns: (read) => {
      const { status, query, order, shown, total } = read();
      return [
        {
          content: `当前列表：状态筛选「${String(status)}」，搜索词「${query ? String(query) : "（空）"}」，按${String(
            order,
          )}，筛剩 ${String(shown)} / 共 ${String(total)} 条。`,
        },
      ];
    },
  },
];

export function findTask(text: string): DemoTurn | null {
  const normalized = text.toLowerCase();
  // 命中最长的关键词优先：否则「删除订单 SO-1001」会被搜索任务（关键词 "so-"）抢走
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

/**
 * 脚本模型：**一句话 → 一套脚本**。
 *
 * 它按「用户消息条数」判断这是不是新一轮对话：
 *   - 变多：用户又发了一句 → 重新挑脚本（`findTask` + 参数替换）；
 *   - 变少：历史被清空（`session.reset()`）→ 同样重来一次。
 * 轮内的多次调用（每做完一步都会再问一次模型）沿用同一套脚本 —— 这正是真模型的形状：
 * 每一步的结果都在消息里，模型据此决定下一步。
 *
 * `options.read` 是**代替脚本模型「读页面」**的钩子：脚本模型读不懂语义，只能靠演示代码
 * 把它此刻该看到的东西读出来再拼进话术（见上面两个状态驱动的任务）。真模型（M2）不需要它：
 * 每轮的系统消息里就有同一份 `<page_data>`（框架拼的，见 packages/agent/src/prompt.ts）。
 */
export function createScriptedLlm(options: {
  read: () => Record<string, unknown>;
  /** 每次模型调用前停一下（见 `pacing.ts`）。真模型不需要：每一轮本来就有网络往返的延迟。 */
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
      const text = lastUserText(messages);
      const task = findTask(text);
      const script = task ? (typeof task.turns === "function" ? task.turns(options.read) : task.turns) : null;
      replay = createReplayLlm(
        script
          ? // 脚本读不懂语义，只能把这句话里的目标（订单号、备注文本）替换进写死的脚本
            applyInput(script, text)
          : [{ content: `（演示模式只认这些关键词：${tasks.map((t) => t.label).join("；")}）` }],
      );
    }

    calls += 1;
    // 第一步不等：点了按钮立刻有反应，不然会觉得「没点动」
    if (calls > 1 && stepDelayMs > 0) await sleep(stepDelayMs);
    return replay(messages, tools, call);
  };
}
