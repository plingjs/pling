<script setup lang="ts">
/**
 * 案例 009：agent 闭环。
 *
 * 左栏是 008 的业务页面（**逐字节没改**），右栏是框架提供的问答入口 <AgentChat>。
 * 这个文件是「业务侧接线」的全部内容：把 registry / policy / 事件流传给 agent 层，
 * 再把 agent 的每一步落进业务自己的审计日志。
 *
 * 本期用**脚本模型**（replay）跑通闭环，不联网、不花钱；接真模型在 M2（见 docs/TUTORIAL.md）。
 */
import { computed, ref } from "vue";
import { createPolicy } from "@pageelf/core";
import {
  Telemetry,
  autoApprove,
  createApprovalQueue,
  createLocalSession,
  createReplayLlm,
  type PendingApproval,
  type ReplayTurn,
  type SessionEvent,
} from "@pageelf/agent";
import { AgentChat, usePageelf } from "@pageelf/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { activity, recordActivity } from "../src/data/activity";

const pageelf = usePageelf();

/**
 * 确认闸门。**默认关掉**，方便先把闭环跑顺、少点几下；
 * 勾上「开启确认闸门」就切回真闸门：写动作会停下等你点按钮，danger 永远只批本次，超时 = 拒绝。
 */
const gateEnabled = ref(false);
const approvals = createApprovalQueue({ timeoutMs: 60_000 });
const policy = createPolicy((request) => (gateEnabled.value ? approvals.channel(request) : autoApprove(request)));
const telemetry = new Telemetry();

const events = ref<SessionEvent[]>([]);
const pending = ref<PendingApproval | null>(null);
const running = ref(false);
let session: ReturnType<typeof createLocalSession> | null = null;

approvals.onChange(() => {
  pending.value = approvals.current();
});

interface DemoTurn {
  label: string;
  keywords: string[];
  turns: ReplayTurn[];
}

/**
 * 回到「全量、未搜索」的基线。
 *
 * 为什么每个要动列表的任务都先来这一步：页面当前的筛选 / 搜索状态**没有暴露给模型**，
 * 模型看不到「列表已经被筛过了」，只会一直朝「更小」的方向找。
 * 浏览器实测：先点「只看待审批」（status=pending），再让助手找 SO-1003（它是「已驳回」），
 * 搜索叠加筛选 → 0 行 → 那一行的动作根本没注册 → ACTION_NOT_FOUND。
 * 这是「状态暴露」缺位最直接的后果（见 docs/TUTORIAL.md）。
 */
const RESET_LIST: ReplayTurn = {
  content: "先把筛选和搜索清掉，回到全量列表。",
  calls: [
    { tool: "set_status", args: { value: "all" } },
    { tool: "search_query", args: { text: "" } },
    { tool: "search_enter", args: { key: "Enter" } },
  ],
};

/** 脚本任务：每条都是「人平时会怎么让助手做」的一句话 */
const tasks: DemoTurn[] = [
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
      // 所以先搜索把它带进来——这正是框架希望的收敛方式（搜索比逐行滚动便宜）。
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
      { content: "已触发导出（这个动作保真度较低，效果以左栏审计日志为准）。" },
    ],
  },
  {
    label: "重置回全量列表",
    keywords: ["重置", "清空", "清掉", "回到全部"],
    turns: [RESET_LIST, { content: "已回到全量列表。" }],
  },
];

function findTask(text: string): DemoTurn | null {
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

/** 输入里提到的订单号（`SO-1001` 这种） */
const ORDER_ID = /SO-\d+/i;

/**
 * 脚本模型读不懂语义，但可以**参数化**：把脚本里写死的订单号换成你说的那个。
 *
 * 没有这一步，输入「删除 SO-1042」会命中「删除」任务、然后去删写死的 SO-1001 ——
 * 说 A 做 B，比做不到更糟。真模型（M2）靠页面上下文自己挑 id，这段就该删掉。
 */
function retarget(turns: readonly ReplayTurn[], orderId: string): ReplayTurn[] {
  const swap = (value: string): string => value.replace(/SO-\d+/gi, orderId);
  return turns.map((turn) => ({
    ...(turn.content === undefined ? {} : { content: swap(turn.content) }),
    ...(turn.calls === undefined
      ? {}
      : {
          calls: turn.calls.map((call) => ({
            ...call,
            tool: swap(call.tool),
            ...(call.args === undefined
              ? {}
              : { args: JSON.parse(swap(JSON.stringify(call.args))) as Record<string, unknown> }),
          })),
        }),
  }));
}

function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  return ((result as { result?: { warning?: string } }).result?.warning) ?? "ok";
}

async function runScript(turns: ReplayTurn[], input: string): Promise<void> {
  // 上一个会话可能还停在确认闸门上：取消它，并把待确认按「拒绝」结清，
  // 否则它永远不结束（浏览器里表现为「运行中…」卡住）。
  session?.cancel();
  approvals.clear();

  events.value = [];
  running.value = true;

  session = createLocalSession({
    id: "demo",
    registry: pageelf.registry,
    policy,
    llm: createReplayLlm(turns),
    telemetry,
    onEvent: (event) => {
      events.value = [...events.value, event];
      tick.value += 1;
      // 业务侧审计：agent 做过的每一步都落到业务自己的日志里（框架不关心业务怎么记）
      if (event.type === "tool_result") {
        recordActivity(event.id, !("error" in event.result), detailOf(event.result));
      }
      if (event.type === "final" || event.type === "cancelled" || event.type === "error") {
        running.value = false;
      }
    },
  });

  await session.send(input);
  running.value = false;
}

function runTask(task: DemoTurn): Promise<void> {
  return runScript(task.turns, task.label);
}

function onSend(text: string): void {
  const task = findTask(text);
  const orderId = text.match(ORDER_ID)?.[0]?.toUpperCase();
  void runScript(
    task
      ? orderId
        ? retarget(task.turns, orderId)
        : task.turns
      : [{ content: `（演示模式只认这些关键词：${tasks.map((t) => t.label).join("；")}）` }],
    text,
  );
}

function onReply(decision: boolean | "always"): void {
  approvals.reply(decision);
}

function onStop(): void {
  session?.cancel();
}

/** telemetry 不是响应式对象，靠这个 tick 把它接进 Vue 的依赖追踪 */
const tick = ref(0);
const summary = computed(() => {
  void tick.value;
  const data = telemetry.summary();
  return `累计动作 ${data.toolCalls} 次 · 重试 ${data.retries} 次`;
});

const auditCount = computed(() => activity.filter((entry) => entry.id.startsWith("approve@") || entry.id.startsWith("remove@") || entry.id.startsWith("toggle") || entry.id.startsWith("set_status") || entry.id.startsWith("search") || entry.id.startsWith("export")).length);
</script>

<template>
  <main class="layout">
    <div class="business">
      <OrderAdmin />
    </div>

    <div class="agent-col">
      <div class="tasks">
        <strong>试一句：</strong>
        <button v-for="task in tasks" :key="task.label" type="button" :disabled="running" @click="runTask(task)">
          {{ task.label }}
        </button>
        <span class="stats">{{ summary }} · 审计 {{ auditCount }} 条</span>
        <label class="gate">
          <input v-model="gateEnabled" type="checkbox" />
          开启确认闸门
        </label>
        <p class="hint">
          默认不弹确认，先把闭环跑顺。勾上「开启确认闸门」后：写动作第一次会弹确认（点「始终允许」之后不再问），
          删除是 danger、永远只批本次，超时按拒绝处理；确认被拒绝时对应的那一步不生效。
          另外，行内动作只暴露给此刻可见的行，所以「审批 / 删除某一行」会先搜索把它带进可见区。
          输入里带上订单号（如「删除 SO-1030」）会替换脚本里的目标——脚本模型读不懂语义，只能做参数替换。
        </p>
      </div>

      <!--
        问答入口来自框架（@pageelf/vue），纯展示：事件流与确认回复都由业务侧接线。
        它不认识任何业务，也不需要知道循环跑在浏览器还是服务端。
      -->
      <AgentChat
        class="chat"
        title="让 agent 操作这个页面"
        :events="events"
        :running="running"
        :pending="pending"
        @send="onSend"
        @reply="onReply"
        @stop="onStop"
      />
    </div>
  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.layout {
  display: grid;
  grid-template-columns: 3fr 2fr;
  gap: 24px;
  padding: 24px;
  align-items: start;
}
.tasks {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 8px;
  font-size: 13px;
}
.tasks .stats {
  color: #888;
  margin-left: auto;
}
.tasks .gate {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #555;
  cursor: pointer;
}
.tasks .hint {
  flex-basis: 100%;
  color: #888;
  margin: 4px 0 0;
}
/* 面板不参与文档高度：固定视口高度 + 自己滚动（见 006 的踩坑记录） */
.agent-col {
  position: sticky;
  top: 24px;
  height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.agent-col .chat {
  flex: 1;
  min-height: 0;
}
</style>
