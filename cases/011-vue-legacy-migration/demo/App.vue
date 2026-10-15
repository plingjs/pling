<script setup lang="ts">
/**
 * 演练台：左栏是**迁移后**的业务页面（`src/`），右栏是接进来的 agent 入口。
 *
 * 注意这个文件属于 `demo/`（演练台 / 接线），不属于业务迁移 diff ——
 * 也就是说：业务代码的改造量 = `legacy/` → `src/` 的 diff；这里全是**新增**能力。
 * 真实项目里这段通常落在独立的「AI 助手」面板 / 侧边栏组件里，不会塞进业务页面。
 *
 * 模型是脚本化的（replay），不联网、不花钱；真模型接入见 docs/AGENT-01.md（M2）。
 */
import { computed, onUnmounted, ref } from "vue";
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
import OrderWorkspace from "../src/components/OrderWorkspace.vue";
import { useActivityStore } from "../src/stores/activityStore";

const pageelf = usePageelf();
const activity = useActivityStore();

/** 确认闸门默认关掉，方便先把闭环跑顺；勾上就切回真闸门（写动作会停下等确认） */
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

const ORDER_ID = /SO-\d+/i;

/** 回到「全量、未搜索」的基线。列表被筛过时，先清干净再找目标更省动作。 */
const RESET_LIST: ReplayTurn = {
  content: "先把筛选和搜索清掉，回到全量列表。",
  calls: [
    { tool: "set_status", args: { value: "all" } },
    { tool: "search_query", args: { text: "" } },
    { tool: "search_enter", args: { key: "Enter" } },
  ],
};

/** 把目标行带进可见区：行内动作只暴露给「此刻可见」的行，搜索比逐行滚动便宜 */
function findRow(id: string): ReplayTurn {
  return {
    content: `${id} 现在不在可见区，我先把它搜出来。`,
    calls: [
      { tool: "search_query", args: { text: id } },
      { tool: "search_enter", args: { key: "Enter" } },
    ],
  };
}

interface DemoTurn {
  label: string;
  keywords: string[];
  turns: ReplayTurn[] | (() => ReplayTurn[]);
}

const tasks: DemoTurn[] = [
  {
    label: "把订单按金额从低到高排序",
    keywords: ["排序", "从低到高", "升序"],
    turns: [{ content: "好，我来切换排序。", calls: [{ tool: "toggle_sort" }] }, { content: "排序已切换。" }],
  },
  {
    label: "搜索订单 SO-1005",
    keywords: ["搜索", "查找", "找一下"],
    turns: [
      RESET_LIST,
      {
        content: "输入关键词，再按回车。",
        calls: [
          { tool: "search_query", args: { text: "SO-1005" } },
          { tool: "search_enter", args: { key: "Enter" } },
        ],
      },
      { content: "搜索完成。" },
    ],
  },
  {
    label: "只看待审批的订单",
    keywords: ["待审批", "只看", "筛选"],
    turns: [
      RESET_LIST,
      { content: "切换到「待审批」。", calls: [{ tool: "set_status", args: { value: "pending" } }] },
      { content: "已按状态筛选为「待审批」。" },
    ],
  },
  {
    label: "删除订单 SO-1042",
    keywords: ["删除", "移除"],
    turns: [
      // 行内动作只暴露给「此刻可见」的行。先清筛选、再搜索，把它带进可见区 ——
      // 比逐行滚动便宜，也不受「当前排序方向」影响。
      RESET_LIST,
      findRow("SO-1042"),
      { content: "删除不可逆，我先发起确认。", calls: [{ tool: "remove@order:SO-1042" }] },
      { content: "处理结束：订单已从列表移除。" },
    ],
  },
  {
    label: "审批通过订单 SO-1001",
    keywords: ["审批", "通过"],
    turns: [RESET_LIST, findRow("SO-1001"), { content: "找到它了，发起审批。", calls: [{ tool: "approve@order:SO-1001" }] }, { content: "审批完成。" }],
  },
  {
    label: "当前列表是什么状态？",
    keywords: ["什么状态", "当前状态"],
    // 状态暴露的直接用法：模型不用猜，直接读 <page_data>（这里由演示代码替脚本模型代读）
    turns: () => {
      const { status, query, order, shown, total } = currentState();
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

function findTask(text: string): DemoTurn | null {
  const normalized = text.toLowerCase();
  // 命中最长的关键词优先：否则「只看待审批的订单」会被「审批」任务抢走
  let best: { task: DemoTurn; score: number } | null = null;
  for (const task of tasks) {
    for (const keyword of task.keywords) {
      if (!normalized.includes(keyword)) continue;
      if (!best || keyword.length > best.score) best = { task, score: keyword.length };
    }
  }
  return best?.task ?? null;
}

/** 替脚本模型代读它此刻该看到的状态（真模型不用这一步，框架会把同一份塞进系统消息） */
function currentState(): Record<string, unknown> {
  return (pageelf.registry.snapshot().state.list ?? {}) as Record<string, unknown>;
}

/** 脚本模型读不懂语义，只能做参数替换：把脚本里写死的订单号换成你说的那个 */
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
      if (event.type === "tool_result") {
        activity.record(event.id, !("error" in event.result), detailOf(event.result));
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
  return runScript(typeof task.turns === "function" ? task.turns() : task.turns, task.label);
}

function onSend(text: string): void {
  const task = findTask(text);
  const orderId = text.match(ORDER_ID)?.[0]?.toUpperCase();
  const base = task ? (typeof task.turns === "function" ? task.turns() : task.turns) : null;
  void runScript(
    base
      ? orderId
        ? retarget(base, orderId)
        : base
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

/** 注册表变更信号：把「模型看到的那份状态」接进依赖追踪 */
const stateTick = ref(0);
const offState = pageelf.registry.onChange(() => {
  stateTick.value += 1;
});
onUnmounted(offState);

const stateJson = computed(() => {
  void stateTick.value;
  return JSON.stringify(pageelf.registry.snapshot().state);
});
</script>

<template>
  <main class="layout">
    <div class="business">
      <OrderWorkspace />
    </div>

    <div class="agent-col">
      <div class="tasks">
        <strong>试一句：</strong>
        <button v-for="task in tasks" :key="task.label" type="button" :disabled="running" @click="runTask(task)">
          {{ task.label }}
        </button>
        <span class="stats">{{ summary }} · 审计 {{ activity.entries.length }} 条</span>
        <label class="gate">
          <input v-model="gateEnabled" type="checkbox" />
          开启确认闸门
        </label>
        <p class="state-readout">
          <span>模型此刻看到的状态（在 demo/main.ts 里一次性暴露，业务组件零改动）：</span><code>{{ stateJson }}</code>
        </p>
        <p class="hint">
          左栏是迁移后的 `src/`，和迁移前的 `legacy/` 行为完全一致 —— 差别只是多了声明。
          行内动作只暴露给此刻可见的行，所以「审批 / 删除某一行」会先把它搜进可见区。
          输入里带上订单号（如「删除 SO-1030」）会替换脚本里的目标。
          <a href="/demo/legacy.html" target="_blank">打开迁移前的样子 ↗</a>
        </p>
      </div>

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
.tasks button {
  padding: 4px 8px;
  border: 1px solid #cfd6e4;
  border-radius: 6px;
  background: #fff;
  font-size: 12px;
  cursor: pointer;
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
.tasks .state-readout,
.tasks .hint {
  flex-basis: 100%;
  margin: 4px 0 0;
  color: #555;
}
.tasks .state-readout code {
  color: #0b7a3f;
}
.tasks .hint {
  color: #888;
}
/* 面板不参与文档高度：固定视口高度 + 自己滚动（见 archive/006 的踩坑记录） */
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
