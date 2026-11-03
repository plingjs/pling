<script setup lang="ts">
import { computed, ref } from "vue";
import type { ToolOptions } from "@plingjs/vue";
import {
  cloneTickets,
  priorityLabel,
  statusLabel,
  type Ticket,
  type TicketStatus,
} from "../data/tickets";

type Filter = "all" | "open" | "progress";

const tickets = ref(cloneTickets());
const query = ref("");
const filter = ref<Filter>("all");
const notice = ref("选一个工单，或直接让右下角的助手帮你完成操作。");
const exported = ref(0);

const visibleTickets = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  return tickets.value.filter((ticket) => {
    if (filter.value === "open" && ticket.status !== "open") return false;
    if (filter.value === "progress" && ticket.status !== "progress") return false;
    if (!keyword) return true;
    return [ticket.id, ticket.subject, ticket.customer].some((value) =>
      value.toLowerCase().includes(keyword),
    );
  });
});

const counts = computed<Record<Filter, number>>(() => ({
  all: tickets.value.length,
  open: tickets.value.filter((ticket) => ticket.status === "open").length,
  progress: tickets.value.filter((ticket) => ticket.status === "progress").length,
}));

const activeCount = computed(
  () => tickets.value.filter((ticket) => ticket.status !== "closed").length,
);

const filterTools: Record<Filter, ToolOptions> = {
  all: { id: "filter_all", desc: "显示全部工单" },
  open: { id: "filter_open", desc: "只看待处理的工单" },
  progress: { id: "filter_progress", desc: "只看处理中的工单" },
};

const closeTool = (ticket: Ticket): ToolOptions => ({
  id: `close_ticket@ticket:${ticket.id}`,
  // 同类行内动作会被折叠成一个模板；说明保持通用，具体目标由 record 提供。
  desc: "关闭指定工单（用 record 指定工单号）",
  kind: "write",
});

function setFilter(next: Filter): void {
  filter.value = next;
  notice.value =
    next === "all" ? "已显示全部工单。" : next === "open" ? "已筛选待处理工单。" : "已筛选处理中工单。";
}

function closeTicket(id: string): void {
  const ticket = tickets.value.find((item) => item.id === id);
  if (!ticket || ticket.status === "closed") return;
  ticket.status = "closed";
  notice.value = `已关闭工单 ${ticket.id}「${ticket.subject}」。`;
}

function exportTickets(): void {
  exported.value += 1;
  notice.value = `已导出 ${tickets.value.length} 条工单摘要（第 ${exported.value} 次）。这个按钮没有声明给 Agent。`;
}

function statusClass(status: TicketStatus): string {
  return `status status--${status}`;
}
</script>

<template>
  <section class="board" aria-labelledby="ticket-board-title">
    <header class="board__header">
      <div>
        <p class="eyebrow">CUSTOMER SUPPORT</p>
        <h1 id="ticket-board-title">客服工单</h1>
        <p class="subtitle">{{ activeCount }} 条未关闭 · {{ counts.open }} 条待处理</p>
      </div>
      <button id="export_tickets" class="ghost-button" type="button" @click="exportTickets">
        导出全部工单
      </button>
    </header>

    <div class="toolbar">
      <label class="search">
        <span class="search__icon" aria-hidden="true">⌕</span>
        <input
          id="ticket_search"
          v-model="query"
          v-tool="{ id: 'search_tickets', desc: '按主题、客户或工单号搜索工单' }"
          type="search"
          placeholder="搜索主题、客户或工单号"
          aria-label="搜索工单"
        />
      </label>

      <div class="filters" aria-label="工单筛选">
        <button
          v-for="item in (['all', 'open', 'progress'] as Filter[])"
          :key="item"
          type="button"
          :class="{ 'is-active': filter === item }"
          :aria-pressed="filter === item"
          v-tool="filterTools[item]"
          @click="setFilter(item)"
        >
          {{ item === "all" ? "全部" : item === "open" ? "待处理" : "处理中" }}
          <span>{{ counts[item] }}</span>
        </button>
      </div>
    </div>

    <p class="notice" role="status">{{ notice }}</p>

    <div v-if="visibleTickets.length" class="ticket-list">
      <article
        v-for="ticket in visibleTickets"
        :key="ticket.id"
        v-record="{
          data: ticket,
          label: `工单 ${ticket.id}｜${ticket.subject}`,
          fields: {
            主题: ticket.subject,
            客户: ticket.customer,
            状态: statusLabel(ticket.status),
            优先级: priorityLabel(ticket.priority),
            更新: ticket.updatedAt,
          },
        }"
        class="ticket"
        :class="{ 'ticket--closed': ticket.status === 'closed' }"
        :data-ticket="ticket.id"
      >
        <div class="ticket__main">
          <div class="ticket__meta">
            <code>{{ ticket.id }}</code>
            <span :class="statusClass(ticket.status)">{{ statusLabel(ticket.status) }}</span>
            <span class="priority" :class="`priority--${ticket.priority}`">
              {{ priorityLabel(ticket.priority) }}优先级
            </span>
          </div>
          <h2>{{ ticket.subject }}</h2>
          <p>{{ ticket.customer }} · 更新于 {{ ticket.updatedAt }}</p>
        </div>
        <button
          type="button"
          class="close-button"
          :disabled="ticket.status === 'closed'"
          v-tool="closeTool(ticket)"
          @click="closeTicket(ticket.id)"
        >
          {{ ticket.status === "closed" ? "已关闭" : "关闭工单" }}
        </button>
      </article>
    </div>

    <div v-else class="empty">
      <strong>没有匹配的工单</strong>
      <p>换个关键词，或把筛选切回“全部”。</p>
    </div>
  </section>
</template>

<style scoped>
.board {
  padding: 26px;
  border: 1px solid #d9e5f2;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 18px 50px rgb(15 67 118 / 8%);
}

.board__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.eyebrow {
  margin: 0 0 5px;
  color: #2e9df7;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.16em;
}

h1 {
  margin: 0;
  color: #12263a;
  font-size: clamp(26px, 4vw, 38px);
  letter-spacing: -0.04em;
}

.subtitle {
  margin: 7px 0 0;
  color: #6b7f93;
  font-size: 13px;
}

.ghost-button,
.filters button,
.close-button {
  font: inherit;
  cursor: pointer;
}

.ghost-button {
  padding: 9px 13px;
  border: 1px solid #cfe2f5;
  border-radius: 9px;
  background: #f7fbff;
  color: #247fc9;
  white-space: nowrap;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 24px;
}

.search {
  position: relative;
  flex: 1;
  min-width: 210px;
}

.search__icon {
  position: absolute;
  top: 50%;
  left: 13px;
  color: #7d94a9;
  font-size: 21px;
  transform: translateY(-54%);
  pointer-events: none;
}

.search input {
  box-sizing: border-box;
  width: 100%;
  padding: 11px 13px 11px 39px;
  border: 1px solid #d8e6f3;
  border-radius: 10px;
  outline: none;
  background: #f9fcff;
  color: #19324a;
}

.search input:focus {
  border-color: #65b7f6;
  box-shadow: 0 0 0 3px rgb(46 157 247 / 13%);
}

.filters {
  display: flex;
  gap: 6px;
  padding: 4px;
  border: 1px solid #e1ebf5;
  border-radius: 11px;
  background: #f7fbff;
}

.filters button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #61788d;
  white-space: nowrap;
}

.filters button span {
  color: #95a9ba;
  font-size: 11px;
}

.filters button.is-active {
  background: #fff;
  color: #1977c4;
  box-shadow: 0 2px 8px rgb(24 91 145 / 10%);
}

.notice {
  min-height: 19px;
  margin: 16px 0 10px;
  color: #72889b;
  font-size: 12px;
}

.ticket-list {
  display: grid;
  gap: 10px;
}

.ticket {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 16px 17px;
  border: 1px solid #e4edf6;
  border-radius: 12px;
  background: linear-gradient(100deg, #fff, #fbfdff);
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.ticket:hover {
  border-color: #b9daf5;
  transform: translateY(-1px);
}

.ticket--closed {
  opacity: 0.62;
  background: #f7f9fb;
}

.ticket__main {
  min-width: 0;
}

.ticket__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ticket__meta code {
  color: #2379bc;
  font-size: 12px;
  font-weight: 700;
}

.status,
.priority {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
}

.status--open {
  background: #e9f6ff;
  color: #1679c7;
}

.status--progress {
  background: #fff3da;
  color: #a66b00;
}

.status--closed {
  background: #edf1f5;
  color: #718395;
}

.priority {
  background: #f2f6fa;
  color: #718395;
}

.priority--high {
  background: #ffedef;
  color: #c33a4b;
}

.ticket h2 {
  margin: 7px 0 3px;
  overflow: hidden;
  color: #1b334a;
  font-size: 15px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ticket p {
  margin: 0;
  color: #8396a8;
  font-size: 12px;
}

.close-button {
  flex: none;
  padding: 7px 10px;
  border: 1px solid #cfe5f7;
  border-radius: 8px;
  background: #fff;
  color: #2b83c9;
  font-size: 12px;
}

.close-button:disabled {
  cursor: default;
  border-color: #e4eaf0;
  color: #98a8b7;
}

.empty {
  padding: 48px 20px;
  border: 1px dashed #cfe0ef;
  border-radius: 12px;
  color: #788ea2;
  text-align: center;
}

.empty strong {
  color: #39546d;
}

.empty p {
  margin: 6px 0 0;
  font-size: 12px;
}

@media (max-width: 640px) {
  .board {
    padding: 18px;
  }

  .board__header,
  .toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .filters {
    overflow-x: auto;
  }

  .ticket {
    align-items: flex-start;
  }
}
</style>
