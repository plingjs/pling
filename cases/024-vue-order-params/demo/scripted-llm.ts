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
  /** 固定脚本，或按「此刻的页面数据」现场生成（状态暴露 / 记录的直接用法） */
  turns: ReplayTurn[] | ((ctx: ScriptedContext) => ReplayTurn[]);
}

/**
 * 脚本模型的「眼睛」——**替代真模型读**，见文件末尾 `createScriptedLlm` 的说明。
 *
 * 两样东西是它能看到、而真模型靠 `<page_data>` 也能看到的：
 *   - `state()`：暴露的状态（`useAgentState`）；
 *   - `records()`：行数据（`v-record`）—— 每一行的字段。
 */
export interface ScriptedContext {
  state: () => Record<string, unknown>;
  records: () => readonly { id: string; label?: string; fields: Record<string, unknown> }[];
}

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
    // 关键词取长一点：「审批列表里的 SO-1003」那条也有「审批」二字，脚本模型按「命中最长的关键词」
    // 挑任务 —— 「滚到下面」(4 字) 一定压过「审批」(2 字)，所以这句话不会被审批那条抢走。
    label: "滚到下面，审批最后一条",
    keywords: ["滚到下面", "滚到底", "往下滚", "滚动", "最下面"],
    // 这一条是 022 的主角：**滚动是异步的，但业务代码里一行「等」都不用写**。
    //
    // 浏览器里 `scrollTo({ behavior: "smooth" })` 要 300–500ms 才到位，而框架是同步取快照的。
    // 这里刻意不写任何等待：如果 settle 不等，下一步「审批」就会因为那一行还没滚进来而
    // 报 ACTION_NOT_FOUND（或更糟：回执说「没观察到变化」）。
    //
    // 目标从**行数据**里取（最后一条）而不是写死 id：脚本模型读不懂语义，
    // 但它可以替真模型读同一份 <page_data>（真模型自己会知道列表里有什么、滚到哪一行）。
    turns: ({ records }) => {
      const rows = records();
      const last = rows[rows.length - 1];
      if (!last) return [{ content: "列表里现在没有订单。" }];
      const position = rows.length; // 行数据是按 DOM 顺序排的 → 最后一条就是列表最下面那一条
      return [
        RESET_LIST,
        {
          content: `列表里列出的最后一条是 ${last.id}，它在可视区之外（列表一共 ${rows.length} 条，一屏只看得到十来条）。我先把它滚进来。`,
          calls: [{ tool: "scroll_orders", args: { position } }],
        },
        { content: "滚到位了，这一笔还没审批，我审批它。", calls: [{ tool: `approve@order:${last.id}` }] },
        { content: `${last.id} 已审批通过（第 ${position} 条，是滚下去才够得着的）。` },
      ];
    },
  },
  {
    /**
     * 024 的主角：**参数不是随便填的**。
     *
     * 这一条流程的四个参数分别带：动态选项（当前订单）/ 静态值域（三种状态）/
     * 日期格式（YYYY-MM-DD）/ 长度上限（20 字）。脚本模型当然会填对；
     * 真模型填错时，错误会在**执行前**回来（见 docs/TUTORIAL.md）。
     */
    label: "把 SO-1002 改成已通过，回款日 2026-11-30，备注「催款」",
    keywords: ["回款", "更新订单", "改成已通过"],
    turns: [
      {
        content: "更新这一条：状态、回款日、备注一次填好。",
        calls: [
          {
            tool: "update_order",
            args: { orderId: "SO-1002", status: "approved", due: "2026-11-30", note: "催款" },
          },
        ],
      },
      { content: "已更新：状态「已通过」、回款日 2026-11-30、备注「催款」。" },
    ],
  },
  {
    /**
     * 「模型填错」的对照：参数校验发生在**确认与页面操作之前**。
     *
     * 这次调用会带着 `2026-13-40` 进来 —— 形状像日期，但十三月四十日不存在。
     * 框架在 executor 里就拒绝了（INVALID_PARAMS），弹窗不会打开、搜索框不会变化；
     * 模型拿到错误后再解释。真模型遇到同样的输入时，也能靠这条错误自救。
     */
    label: "（故意传错）回款日写成 2026-13-40",
    keywords: ["13-40", "故意传错", "非法日期"],
    turns: [
      {
        content: "我先把这条更新发出去（这个日期其实不合法）。",
        calls: [
          {
            tool: "update_order",
            args: { orderId: "SO-1002", status: "approved", due: "2026-13-40", note: "催款" },
          },
        ],
      },
      {
        content:
          "框架在执行前拒绝了（INVALID_PARAMS）：`due` 需要是真实存在的日期（YYYY-MM-DD），2026-13-40 不是。弹窗没有打开，搜索框也没有变化 —— 请换成例如 2026-11-30 再试。",
      },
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
    // 023 的**对照组**：同一件事，让 agent 自己一步步做 —— 5 轮模型往返。
    // 「一条流程」那条（见下面 fill_note）做完是 1 次工具调用，两条并排跑一遍，
    // 浮窗「最近操作」里差多少一眼就看出来了。
    // 标签里刻意不写「备注：X」这种句式：脚本模型的参数替换会把「备注：」后面那截当成用户要的备注
    // （`replay-args.ts` 的 noteIn）—— 按钮文案等于用户说的那句话，句式就得像人话。
    label: "（对照）一步步做同一件事（5 轮）",
    keywords: ["编辑", "备注", "弹窗", "一步步", "对照"],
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
    /**
     * 023 的主角：**一次业务操作 = 1 个 tool**（内部 8 步）。
     *
     * 脚本里只写一个 `fill_note` 调用 —— 顺序、每步之间的落定、收尾清搜索，
     * 全都是业务在 `v-tool` 的 `steps` 里声明好、由框架执行的。
     * 参数里的订单号 / 备注会被用户那句话替换掉（`replay-args.ts`）。
     */
    label: "把 SO-1002 的备注改成「约吃饭」（一条流程）",
    keywords: ["一条流程", "流程", "一步到位", "一次做完"],
    turns: [
      {
        content: "这是一条**流程动作**：一次调用就把「清筛选 → 搜索 → 开弹窗 → 填备注 → 保存 → 清搜索」走完。",
        calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: DEFAULT_NOTE } }],
      },
      { content: "备注已写入，搜索框也清干净了 —— 列表回到全量状态。" },
    ],
  },
  {
    label: "删掉 SO-1001（一条流程，危险）",
    keywords: ["删掉", "删除流程", "流程删除"],
    turns: [
      {
        content: "删除不可逆，我走这条 danger 流程：先恢复全量列表、搜出目标、再删掉，最后把搜索清掉。",
        calls: [{ tool: "delete_order", args: { orderId: "SO-1001" } }],
      },
      { content: "已完成：订单已删除，列表已回到全量状态。" },
    ],
  },
  {
    label: "重置回全量列表",
    keywords: ["重置", "清空", "清掉", "回到全部"],
    turns: [RESET_LIST, { content: "已回到全量列表。" }],
  },
  {
    label: "审批金额最高的那一笔订单",
    keywords: ["金额最高", "最贵", "金额最大"],
    // 这条任务的看点：**决策来自数据，不是来自动作清单**。
    // 脚本模型在这里替真模型读了 `v-record` 登记的行数据（真模型读的是同一份 <page_data>）。
    // 没有记录时，「金额最高的是谁」只能靠猜，或者一行一行点开看。
    turns: ({ records }) => {
      const top = [...records()].sort((a, b) => Number(b.fields.金额) - Number(a.fields.金额))[0];
      if (!top) return [{ content: "列表里现在没有订单。" }];
      const amount = String(top.fields.金额);
      return [
        RESET_LIST,
        {
          content: `金额最高的是 ${top.id}（${amount}），先把它搜出来。`,
          calls: [
            { tool: "search_query", args: { text: top.id } },
            { tool: "search_enter", args: { key: "Enter" } },
          ],
        },
        { content: `审批 ${top.id}。`, calls: [{ tool: `approve@order:${top.id}` }] },
        { content: `${top.id} 已审批通过（金额 ${amount}）。` },
      ];
    },
  },
  {
    label: "确保列表是未筛选状态",
    keywords: ["确保", "未筛选"],
    // 状态驱动决策：干净就什么都不做（0 个动作），脏了才清。
    // 没有状态暴露时，「要不要清」只能靠盲猜或一律重置 —— 白花动作，还可能把用户刚筛好的条件清掉。
    turns: ({ state }) => {
      const { status, query } = state();
      const clean = status === "all" && !query;
      return clean
        ? [{ content: "列表已经是未筛选状态（全部状态、没有搜索词），无需操作。" }]
        : [RESET_LIST, { content: "刚才列表被筛过，我已经把筛选和搜索词清掉了。" }];
    },
  },
  {
    label: "当前列表是什么状态？",
    keywords: ["什么状态", "当前状态"],
    turns: ({ state }) => {
      const { status, query, order, shown, total } = state();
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
  readRecords: () => readonly { id: string; label?: string; fields: Record<string, unknown> }[];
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
      const context: ScriptedContext = { state: options.read, records: options.readRecords };
      const script = task ? (typeof task.turns === "function" ? task.turns(context) : task.turns) : null;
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
