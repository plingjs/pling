<script setup lang="ts">
import { computed, ref } from "vue";
import { AgentInline, usePling } from "@plingjs/vue";

interface Order {
  id: string;
  customer: string;
  amount: number;
  status: "Pending" | "Approved";
  risk: "low" | "medium" | "high";
  reviewed: boolean;
}

const pi = usePling();
const search = ref("");
const orders = ref<Order[]>([
  { id: "SO-2041", customer: "Acme", amount: 12800, status: "Pending", risk: "high", reviewed: false },
  { id: "SO-2042", customer: "Globex", amount: 4200, status: "Pending", risk: "medium", reviewed: false },
  { id: "SO-2043", customer: "Hooli", amount: 930, status: "Pending", risk: "low", reviewed: true },
  { id: "SO-2044", customer: "Initech", amount: 7600, status: "Approved", risk: "medium", reviewed: true },
  { id: "SO-2045", customer: "Umbrella", amount: 15400, status: "Pending", risk: "high", reviewed: false },
]);

const visibleOrders = computed(() => {
  const needle = search.value.trim().toLowerCase();
  if (!needle) return orders.value;
  return orders.value.filter((order) =>
    [order.id, order.customer, order.status, order.risk].some((value) => value.toLowerCase().includes(needle)),
  );
});
const pendingCount = computed(() => orders.value.filter((order) => order.status === "Pending").length);

const summaryPrompt = "Summarize the pending orders and name the highest-risk order.";
const reviewPrompt = "Review the pending orders and tell me which ones need attention first.";

function riskPrompt(order: Order): string {
  return `Explain the risk in order ${order.id} for ${order.customer} and recommend the next action.`;
}

function approve(order: Order): void {
  if (order.status === "Approved") return;
  order.status = "Approved";
  order.reviewed = true;
}

function askRisk(order: Order): void {
  void pi.ask(riskPrompt(order)).catch(() => {
    // The framework reports missing surfaces through onWarn; the demo keeps the click safe.
  });
}
</script>

<template>
  <div class="workbench">
    <section class="queue" aria-labelledby="queue-title">
      <header class="queue__head">
        <div>
          <p class="queue__eyebrow">Revenue operations</p>
          <h2 id="queue-title">Order queue</h2>
          <p class="queue__meta">{{ pendingCount }} pending · {{ orders.length }} total</p>
        </div>
        <div class="smart-actions" aria-label="Smart actions">
          <button id="summary-task" type="button" class="smart" v-task="summaryPrompt">
            <span aria-hidden="true">✦</span> Summarize queue
          </button>
          <button id="review-task" type="button" class="smart" v-task="reviewPrompt">
            <span aria-hidden="true">✦</span> Triage risk
          </button>
          <button
            id="approve-risk-task"
            type="button"
            class="smart"
            v-task="'Approve the highest-risk pending order.'"
          >
            <span aria-hidden="true">✦</span> Approve highest risk
          </button>
        </div>
      </header>

      <label class="search">
        <span>Search</span>
        <input
          v-model="search"
          type="search"
          placeholder="Order, customer, status or risk"
          v-tool="{ id: 'order_search', action: 'fill', desc: 'Filter the order queue by order id, customer, status or risk' }"
        />
      </label>

      <section
        v-scope="{ id: 'order_queue', label: 'Order queue', description: 'Pending and approved orders shown as cards', role: 'list' }"
        class="order-list"
      >
        <article
          v-for="order in visibleOrders"
          :key="order.id"
          class="order-card"
          :class="{ 'is-high': order.risk === 'high', 'is-approved': order.status === 'Approved' }"
          :data-order="order.id"
          v-record="{ id: order.id, label: `${order.id} · ${order.customer}`, fields: { customer: order.customer, amount: order.amount, status: order.status, risk: order.risk, reviewed: order.reviewed } }"
        >
          <div class="order-card__main">
            <div class="order-card__identity">
              <strong>{{ order.id }}</strong>
              <span>{{ order.customer }}</span>
            </div>
            <div class="order-card__facts">
              <span class="amount">¥{{ order.amount.toLocaleString("en-US") }}</span>
              <span class="pill" :class="`risk-${order.risk}`">{{ order.risk }} risk</span>
              <span class="pill" :class="{ approved: order.status === 'Approved' }">{{ order.status }}</span>
            </div>
          </div>

          <div class="order-card__actions">
            <button
              :id="`risk-task-${order.id}`"
              type="button"
              class="smart smart--small"
              v-task="{ prompt: riskPrompt(order) }"
            >
              ✦ Explain risk
            </button>
            <button :id="`ask-risk-${order.id}`" type="button" class="link" @click="askRisk(order)">
              Ask in chat
            </button>
            <button
              :id="`approve-${order.id}`"
              type="button"
              class="approve"
              :disabled="order.status === 'Approved'"
              v-tool="{ id: `approve@${order.id}`, kind: 'danger', confirm: true, desc: `Approve order ${order.id} for ${order.customer}` }"
              @click="approve(order)"
            >
              Approve
            </button>
          </div>
        </article>

        <p v-if="visibleOrders.length === 0" class="empty">No orders match this filter.</p>
      </section>
    </section>

    <aside class="assistant" aria-label="Shared order copilot">
      <div class="assistant__label">
        <span class="assistant__dot" aria-hidden="true" />
        Shared assistant
      </div>
      <AgentInline
        class="embedded-agent"
        title="Order copilot"
        placeholder="Ask about the queue or an order…"
        :quick="['Which orders are highest risk?', 'Summarize the pending queue']"
      />
    </aside>
  </div>
</template>

<style scoped>
.workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(360px, 430px);
  gap: 20px;
  align-items: start;
}
.queue,
.assistant {
  border: 1px solid #dbe6f2;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 18px 44px rgb(15 23 42 / 7%);
}
.queue {
  padding: 20px;
}
.queue__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.queue__eyebrow {
  margin: 0 0 4px;
  color: #2e9df7;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.queue h2 {
  margin: 0;
  font-size: 24px;
}
.queue__meta {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 13px;
}
.smart-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.smart,
.approve,
.link {
  border-radius: 9px;
  cursor: pointer;
}
.smart {
  padding: 8px 12px;
  border: 1px solid #a7d6fb;
  background: linear-gradient(180deg, #f7fbff, #eaf6ff);
  color: #0b6db7;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 4px 14px rgb(46 157 247 / 10%);
}
.smart:hover {
  border-color: #2e9df7;
  background: #e2f2ff;
}
.smart--small {
  padding: 5px 9px;
  font-size: 12px;
}
.search {
  display: grid;
  gap: 6px;
  margin: 20px 0 14px;
  color: #475569;
  font-size: 12px;
  font-weight: 600;
}
.search input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  color: #0f172a;
  font-size: 14px;
  font-weight: 400;
}
.search input:focus {
  border-color: #2e9df7;
  outline: 3px solid rgb(46 157 247 / 16%);
}
.order-list {
  display: grid;
  gap: 10px;
}
.order-card {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid #e2e8f0;
  border-left: 3px solid #cbd5e1;
  border-radius: 12px;
  background: #fff;
}
.order-card.is-high {
  border-left-color: #f97316;
}
.order-card.is-approved {
  background: #f8fafc;
}
.order-card__main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.order-card__identity {
  display: grid;
  gap: 3px;
}
.order-card__identity strong {
  font-size: 15px;
}
.order-card__identity span {
  color: #64748b;
  font-size: 13px;
}
.order-card__facts {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  align-items: center;
}
.amount {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
}
.pill {
  padding: 3px 7px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 11px;
  text-transform: capitalize;
  white-space: nowrap;
}
.pill.risk-high {
  background: #fff1e8;
  color: #c2410c;
}
.pill.risk-medium {
  background: #fffbeb;
  color: #a16207;
}
.pill.risk-low {
  background: #f0fdf4;
  color: #15803d;
}
.pill.approved {
  background: #eaf6ff;
  color: #0b6db7;
}
.order-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}
.approve {
  margin-left: auto;
  padding: 6px 10px;
  border: 1px solid #fecaca;
  background: #fff;
  color: #b91c1c;
  font-size: 12px;
}
.approve:disabled {
  border-color: #e2e8f0;
  color: #94a3b8;
  cursor: not-allowed;
}
.link {
  padding: 4px 2px;
  border: 0;
  background: none;
  color: #0b6db7;
  font-size: 12px;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.empty {
  margin: 18px 0;
  color: #94a3b8;
  text-align: center;
}
.assistant {
  position: sticky;
  top: 20px;
  padding: 12px;
  background: linear-gradient(180deg, #f8fbff, #eef7ff);
}
.assistant__label {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 2px 4px 10px;
  color: #475569;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.02em;
}
.assistant__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 0 4px rgb(34 197 94 / 14%);
}
.embedded-agent {
  --pling-inline-height: calc(100vh - 178px);
}
@media (max-width: 940px) {
  .workbench {
    grid-template-columns: 1fr;
  }
  .assistant {
    position: static;
  }
  .embedded-agent {
    --pling-inline-height: min(680px, calc(100vh - 80px));
  }
}
@media (max-width: 640px) {
  .queue__head,
  .order-card__main {
    flex-direction: column;
  }
  .smart-actions,
  .order-card__facts {
    justify-content: flex-start;
  }
  .approve {
    margin-left: 0;
  }
}
</style>
