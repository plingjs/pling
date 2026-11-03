/**
 * 演示用的**脚本模型**（demo 专用，不属于框架，也不属于业务）。
 *
 * 这个案例要验证的是「模型读不读得到行数据」，不是模型本身的能力，所以把
 * 「模型该说什么」录成脚本 → 不联网、不花钱、每次点都一样，谁都能复现。
 * 接了真模型（`.env.local` 里配了 `VITE_AGENT_*`）时，整个文件就不会被用到（见 `App.vue`）。
 *
 * 关键的一点：这几条任务的**决策都来自记录**（`v-record` 登记的行数据），
 * 而不是把「第几条」「t4」写死在脚本里 —— 真模型读的是框架拼进 `<page_data>` 的同一份数据。
 */
import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";

/** 模型能看到的一条记录（就是快照里的 `records`） */
export interface ScriptedRecord {
  id: string;
  label?: string;
  fields: Record<string, unknown>;
}

export interface ScriptedContext {
  /** 行数据（`v-record`）—— 这个案例里模型的「眼睛」 */
  records: () => readonly ScriptedRecord[];
  /** 用户这句话的原文：脚本模型读不懂语义，只能做关键词匹配 + 参数替换 */
  input: string;
}

export interface DemoTurn {
  label: string;
  keywords: string[];
  /** 固定脚本，或按「此刻的页面数据」现场生成 */
  turns: ReplayTurn[] | ((ctx: ScriptedContext) => ReplayTurn[]);
}

const NOT_DONE = (record: ScriptedRecord): boolean => record.fields.已完成 !== true;

/** 输入里被引号括起来的那段文本（「给猫买猫粮」/“…”/'…'） */
export function quotedIn(text: string): string | null {
  const matched = text.match(/[「“"'`]([^」”"'`]+)[」”"'`]/);
  return matched?.[1]?.trim() || null;
}

/** 优先级字段是中文标签（高/中/低），脚本模型读到的就是它 */
const HIGH = "高";

export const tasks: DemoTurn[] = [
  {
    label: "把优先级最高的一件事标记完成",
    keywords: ["优先级最高", "最重要", "最要紧"],
    // 决策来自数据：先在记录里找出「未完成 + 高优先级」的那一条，再动它
    turns: ({ records }) => {
      const target = records().find((record) => NOT_DONE(record) && record.fields.优先级 === HIGH);
      if (!target) return [{ content: "现在没有未完成的高优先级待办。" }];
      return [
        {
          content: `未完成的高优先级待办是「${String(target.fields.内容)}」，我来勾掉它。`,
          calls: [{ tool: "toggle", args: { record: target.id } }],
        },
        { content: `「${String(target.fields.内容)}」已标记完成。` },
      ];
    },
  },
  {
    label: "把已完成的待办都清掉",
    keywords: ["已完成", "清掉", "清理", "归档"],
    // 同样来自数据：有几条已完成的，就删几条（而不是点那个写死的「清除已完成」按钮）
    turns: ({ records }) => {
      const done = records().filter((record) => record.fields.已完成 === true);
      if (!done.length) return [{ content: "现在没有已完成的待办，不用清理。" }];
      return [
        {
          content: `有 ${done.length} 条已完成，我逐条删掉。`,
          // `remove` 是**一条**模板动作，用 record 分别指向每一行（S2b 的折叠）
          calls: done.map((record) => ({ tool: "remove", args: { record: record.id } })),
        },
        { content: `已清掉 ${done.length} 条已完成的待办。` },
      ];
    },
  },
  {
    label: "把「给猫买猫粮」改成高优先级",
    keywords: ["优先级改", "改成高", "调成高"],
    // 「说 A 就必须做 A」：目标从记录里**按名字**找（找不到就直说），不是脚本里写死的 id
    turns: ({ records, input }) => {
      const wanted = quotedIn(input) ?? "给猫买猫粮";
      const target = records().find((record) => String(record.fields.内容).includes(wanted));
      if (!target) return [{ content: `列表里没有叫「${wanted}」的待办，我先不动手。` }];
      return [
        {
          content: `把「${String(target.fields.内容)}」的优先级改成高。`,
          calls: [{ tool: "priority", args: { record: target.id, value: "high" } }],
        },
        { content: `「${String(target.fields.内容)}」现在是高优先级。` },
      ];
    },
  },
  {
    label: "把「给猫买猫粮」挪到最前面",
    keywords: ["最前面", "置顶", "排到第一", "挪到第一", "排在最前"],
    // 排序也是**一条动作两个参数**（不是一步步地挪）：决策同样来自记录 ——
    // 先在行数据里按内容找到那一条，拿到它的 id，再说「挪到第 1 位」。
    turns: ({ records, input }) => {
      const text = quotedIn(input);
      const target = text ? records().find((record) => String(record.fields.内容) === text) : undefined;
      if (!target) return [{ content: "用引号说清是哪一条就行，比如「把『给猫买猫粮』挪到最前面」。" }];
      if (records()[0]?.id === target.id) return [{ content: `「${text}」已经在最前面了。` }];
      return [
        {
          content: `好，把「${text}」排到最前面。`,
          calls: [{ tool: "reorder", args: { item: target.id, position: 1 } }],
        },
        { content: `已经把「${text}」排到最前面了。` },
      ];
    },
  },
  {
    label: "添加一条「买牛奶」",
    keywords: ["添加", "新增", "加一条", "买牛奶"],
    // 这一版的写操作要走 400ms 的假接口 —— `composer_submit` 声明了 `expect`，
    // 所以框架会等这条真的进列表才回话（回执里能看到那句判据）。
    turns: [
      { content: "好，我加一条。", calls: [{ tool: "composer_text", args: { text: "买牛奶" } }] },
      { content: "提交。", calls: [{ tool: "composer_submit" }] },
      {
        content:
          "已经加进列表了。这次的回执里多了一句 expect：「新待办出现在列表里」—— " +
          "接口要 400ms 才回来，框架是**等到它真的出现**才报成功的（不是猜的）。",
      },
    ],
  },
  {
    label: "删除「给猫买猫粮」",
    keywords: ["删除", "删掉", "买猫粮"],
    turns: ({ records, input }) => {
      const wanted = quotedIn(input) ?? "给猫买猫粮";
      const target = records().find((record) => String(record.fields.内容).includes(wanted));
      if (!target) return [{ content: `列表里没有「${wanted}」。` }];
      return [
        {
          content: `删掉「${String(target.fields.内容)}」。`,
          calls: [{ tool: "remove", args: { record: target.id } }],
        },
        {
          content:
            `已删除「${String(target.fields.内容)}」。删除也走接口，所以它同样声明了 expect —— ` +
            "回执里的「已确认这件事发生了」就是这么来的。",
        },
      ];
    },
  },
  {
    label: "切回「全部」筛选",
    keywords: ["全部", "清掉筛选", "取消筛选"],
    // 这条任务专门用来演示 S3 的「无变化」：页面本来就在「全部」时，
    // filter_all 不会改变任何东西 —— 成功回执里的 changed 会说 `observed: false`。
    turns: [
      { content: "好，切回全部列表。", calls: [{ tool: "filter_all" }] },
      {
        content:
          "已经切到「全部」了。如果本来就停在「全部」，这一步不会改变任何东西 —— " +
          "回执里的 changed 会如实说明「没观察到变化」，而不是假装做了什么。",
      },
    ],
  },
  {
    label: "给我制定一天的待办计划",
    keywords: ["制定", "计划", "安排"],
    turns: [
      { content: "好，我按一天三段来安排，加三条待办。" },
      { content: "上午：梳理今天要交付的一件事。", calls: [{ tool: "composer_text", args: { text: "上午：梳理今天要交付的一件事" } }] },
      { content: "下午：专注推进那件事。", calls: [{ tool: "composer_submit" }, { tool: "composer_text", args: { text: "下午：专注推进那件事" } }] },
      { content: "晚上：复盘并记录。", calls: [{ tool: "composer_submit" }, { tool: "composer_text", args: { text: "晚上：复盘今天并写三行记录" } }] },
      { content: "三条已加好：上午梳理、下午推进、晚上复盘。", calls: [{ tool: "composer_submit" }] },
    ],
  },
];

function findTask(text: string): DemoTurn | null {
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

export function createScriptedLlm(options: {
  records: () => readonly ScriptedRecord[];
  /** 每次模型调用前停一下（见 `pacing.ts`）。真模型不需要：每一轮本来就有网络往返的延迟。 */
  stepDelayMs?: number;
}): Llm {
  const stepDelayMs = options.stepDelayMs ?? 0;
  let context: ScriptedContext = { records: options.records, input: "" };
  let replay = createReplayLlm([]);
  let lastUserCount = 0;
  let calls = 0;

  return async (messages: LlmMessage[], tools: LlmToolSchema[], call?: LlmCallOptions): Promise<LlmResult> => {
    const count = userCount(messages);
    if (count !== lastUserCount) {
      lastUserCount = count;
      calls = 0;
      const text = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
      context = { records: options.records, input: text };
      const task = findTask(text);
      const script = task ? (typeof task.turns === "function" ? task.turns(context) : task.turns) : null;
      replay = createReplayLlm(
        script ??
          [{ content: `（演示模式只认这些关键词：${tasks.map((item) => item.label).join("；")}）` }],
      );
    }

    calls += 1;
    // 第一步不等：点了按钮立刻有反应，不然会觉得「没点动」
    if (calls > 1 && stepDelayMs > 0) await sleep(stepDelayMs);
    return replay(messages, tools, call);
  };
}
