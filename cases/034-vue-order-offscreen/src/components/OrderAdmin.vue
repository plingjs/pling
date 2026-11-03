<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { activity, recordActivity } from "../data/activity";
import { makeOrders, STATUS_LABEL, STATUS_OPTIONS, type Order } from "../data/orders";
import { useAgentState, usePling } from "@plingjs/vue";
import ExportMenu from "./ExportMenu.vue";
import EditDialog from "./EditDialog.vue";
import SortToggle from "./SortToggle.vue";
import StatusSelect from "./StatusSelect.vue";

const pi = usePling();

const orders = ref<Order[]>(makeOrders());
const query = ref("");
const appliedQuery = ref("");
const status = ref("all");
const ascending = ref(false);

const filtered = computed(() => {
  const keyword = appliedQuery.value.toLowerCase();
  return orders.value
    .filter((order) => status.value === "all" || order.status === status.value)
    .filter(
      (order) => !keyword || order.id.toLowerCase().includes(keyword) || order.customer.toLowerCase().includes(keyword),
    );
});

const sorted = computed(() =>
  [...filtered.value].sort((a, b) => (ascending.value ? a.amount - b.amount : b.amount - a.amount)),
);

function submitSearch(): void {
  appliedQuery.value = query.value.trim();
}
function changeStatus(value: string): void {
  status.value = value;
}
function toggleSort(): void {
  ascending.value = !ascending.value;
}
function exportReport(): void {
  recordActivity("ui:导出报表", true, "业务侧动作（人点的，或 target 定位对了）");
}
function openExportSettings(): void {
  recordActivity("ui:导出设置", true, "业务侧动作");
}
function approve(id: string): void {
  const order = orders.value.find((o) => o.id === id);
  if (order) order.status = "approved";
}
function remove(id: string): void {
  orders.value = orders.value.filter((o) => o.id !== id);
}

/**
 * 「把列表滚到第 N 条」—— **业务自己给的一条滚动动作**（022 的主角之一）。
 *
 * 为什么不靠框架自动生成的 `pling_scroll_orders`：那条只会「往下滚一屏」，
 * 它不知道你的列表多高、更不知道你想去哪一条。要滚到第 35 条，agent 得
 * 「滚一次 → 看一次 → 再滚」—— 每一步都是一轮模型往返（钱 + 延迟）。
 * 给一条带 `position` 的动作就一步到位（和 018 的 `reorder` 同一个道理）。
 *
 * 写法上**没有任何特别之处**：就是最普通的滚动代码。一行「等它滚完」都不用写 ——
 * 平滑滚动是异步的（300–500ms），而框架的 `settle` 会等页面停下来再取快照，
 * 所以滚动之后的可见性、变更证据、动作清单都是**滚到位之后**的样子。
 * 这条滚动动作来自 022；034 进一步证明：即使不先调用它，目标行也能按 record 直接操作。
 */
const ROW_H = 28; // 一行的高度：只用来算「第 N 条大概在哪个位置」，不需要像素级精确
const scrollOrders = {
  id: "scroll_orders",
  desc: "滚动订单列表：把第 N 条滚进可视区（列表是行结构，1 = 第一条）",
  params: [{ name: "position", label: "滚到第几条，从 1 开始（超出范围会夹到两头）", type: "number" as const }],
  run: (args: Record<string, unknown>) => {
    const box = wrap.value;
    if (!box) return;
    const total = sorted.value.length;
    const index = Math.min(Math.max(1, Math.round(Number(args.position))), Math.max(total, 1));
    const top = Math.max(0, (index - 1) * ROW_H);
    // `behavior: "smooth"` 是异步的（要 300–500ms）—— 等它的是框架的 settle，业务不用管。
    // 没有 scrollTo 的环境（老浏览器 / 测试用的 jsdom）退回直接赋值，一样是「滚动」。
    if (typeof box.scrollTo === "function") box.scrollTo({ top, behavior: "smooth" });
    else box.scrollTop = top;
  },
};

/**
 * 编辑弹窗。业务侧一共就这几行 —— 打开 / 保存 / 取消。
 *
 * 注意 `inert` + `aria-hidden`：这是**真实 UI 库打开模态时的标准做法**
 * （Element Plus、Ant Design 都给背景加这两个标记）。对框架来说它是层叠的
 * 语义信号 —— 有了它，「弹窗开着时底下那一堆动作点不到」这件事不需要任何布局就能判出来。
 */
const editing = ref<Order | null>(null);
function openEditor(id: string): void {
  editing.value = orders.value.find((order) => order.id === id) ?? null;
}
function saveEdit(note: string): void {
  const order = editing.value;
  if (!order) return;
  order.note = note.trim();
  recordActivity(`edit@order:${order.id}`, true, `备注改为「${order.note || "(空)"}」`);
  editing.value = null;
}
function cancelEdit(): void {
  editing.value = null;
}

/**
 * 状态暴露：让 agent 看到列表**此刻是什么样**，而不只是「能点什么」。
 *
 * 为什么必须有这几个值：搜索框 / 状态筛选器的「当前值」不在动作里。
 * 没有它，agent 看到列表被筛成 0 行时只会继续朝「更小」的方向找
 * （实测：先筛「待审批」再找 SO-1003 → 0 行 → ACTION_NOT_FOUND）。
 *
 * 只挑对 agent 有意义的值，不是把这个组件的数据全倒出去：
 * 过滤条件 + 排序 + 「筛剩几条 / 共几条」——最后两个让它知道「列表被缩小了」。
 */
useAgentState(
  "list",
  () => ({
    status: status.value,
    query: appliedQuery.value,
    order: ascending.value ? "金额升序" : "金额降序",
    shown: sorted.value.length,
    total: orders.value.length,
  }),
  { description: "订单列表当前的筛选 / 搜索 / 排序，以及筛剩几条、共几条" },
);

// 可见性高亮：只用来肉眼观察「哪些行此刻暴露给 agent」，框架本身不依赖它
// （被遮罩盖住的行也会从高亮里消失 —— 和 agent 看到的清单是同一套判定）
const wrap = ref<HTMLElement | null>(null);
const visibleIds = ref<Set<string>>(new Set());
function syncVisible(): void {
  const next = new Set<string>();
  wrap.value?.querySelectorAll<HTMLElement>("tr[data-order]").forEach((row) => {
    const button = row.querySelector("button");
    if (button && pi.scopes.isVisible(button)) next.add(row.dataset.order!);
  });
  visibleIds.value = next;
}
let off: (() => void) | null = null;
onMounted(() => {
  syncVisible();
  off = pi.scopes.onChange(syncVisible);
});
onUnmounted(() => off?.());
</script>

<template>
  <!--
    弹窗打开时：给背景加 inert + aria-hidden（真实 UI 库的做法）。
    这一行就是「层叠」在业务侧的全部成本 —— agent 立刻知道底下的动作此刻点不到、为什么点不到。
  -->
  <section class="admin" :inert="editing ? true : undefined" :aria-hidden="editing ? 'true' : undefined">
    <h2>订单后台（层叠：编辑弹窗）</h2>

    <p class="row">
      <input
        v-model="query"
        placeholder="订单号 / 客户"
        @keydown.enter="submitSearch"
        v-tool="[
          { id: 'search_query', action: 'fill', desc: '输入订单号或客户关键词' },
          { id: 'search_enter', action: 'press', key: 'Enter', desc: '按回车执行搜索' },
        ]"
      />
      <button type="button" @click="submitSearch" v-tool="{ id: 'search_submit', desc: '执行搜索（提交输入的关键词）' }">
        搜索
      </button>

      <!-- 自定义组件 + run → 保真度 high（注入，保证生效） -->
      <StatusSelect
        v-model="status"
        :options="STATUS_OPTIONS"
        v-tool="{
          id: 'set_status',
          action: 'select',
          desc: '按状态筛选订单（all/pending/approved/rejected）',
          run: (value) => changeStatus(String(value)),
        }"
      />

      <!-- 006 里这里要写 run 才能生效；007 起框架会自己把目标定位到内层 <button> → auto -->
      <SortToggle
        :ascending="ascending"
        @toggle="toggleSort"
        v-tool="{ id: 'toggle_sort', desc: '切换按金额排序（框架自动定位到内层按钮）' }"
      />

      <!-- 保真度对照：同一个组件，两个声明 -->
      <ExportMenu
        @export="exportReport"
        @settings="openExportSettings"
        v-tool="[
          { id: 'export_report', desc: '导出报表（低保真度对照：内层有两个按钮，框架无法确定点哪个）' },
          { id: 'export_report_targeted', target: 'button.primary', desc: '导出报表（显式 target 消歧 → 一定点对）' },
        ]"
      />
    </p>

    <!-- 容器级作用域：子元素里的 v-tool 自动继承；视口内元素自动激活，滚动探索动作自动生成 -->
    <!--
  容器上挂了两个东西：
    · v-scope —— 区域（视口内的行内动作才进快照，滚动探索动作自动生成）；
    · v-tool   —— 业务自己的「滚到第 N 条」（沿用 022 的声明）。
  滚动动作**不需要**写在每个按钮上，也不需要写「等滚动结束」——
  它和普通动作一样执行，时序由框架的 settle 兜住。
-->
<div
  ref="wrap"
  class="table-wrap"
  v-scope="{ id: 'orders', label: '订单列表' }"
  v-tool="scrollOrders"
>
      <table class="orders">
        <thead>
          <tr>
            <th>订单号</th>
            <th>客户</th>
            <th>金额</th>
            <th>状态</th>
            <th>备注</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <!--
            016 新增的**唯一**一行：把这一行的业务数据登记成「记录」。
            从此模型不只看到「能删 SO-1001」，还看得到「SO-1001 的金额是 3200、状态是待审批」。
            主键取 order.id（没写 id 就找 key）；其余字段整行读进去。
          -->
          <tr
            v-for="order in sorted"
            :key="order.id"
            :data-order="order.id"
            :class="{ scoped: visibleIds.has(order.id) }"
            v-record="order"
          >
            <td>{{ order.id }}</td>
            <td>{{ order.customer }}</td>
            <td>{{ order.amount }}</td>
            <td>{{ STATUS_LABEL[order.status] }}</td>
            <td class="note">{{ order.note || "—" }}</td>
            <td class="row">
              <button
                type="button"
                @click="openEditor(order.id)"
                v-tool="{ id: `edit@order:${order.id}`, desc: `编辑订单 ${order.id}（打开编辑弹窗）` }"
              >
                编辑
              </button>
              <button
                type="button"
                @click="approve(order.id)"
                v-tool="{ id: `approve@order:${order.id}`, desc: `审批通过订单 ${order.id}` }"
              >
                审批
              </button>
              <button
                type="button"
                @click="remove(order.id)"
                v-tool="{ id: `remove@order:${order.id}`, kind: 'danger', desc: `删除订单 ${order.id}` }"
              >
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="meta">
      共 {{ sorted.length }} 条；高亮行 = 此刻在视口内的行。视口外的行也能被 agent 按 record 引用，
      执行时框架会先自动滚到目标。
    </p>

    <!-- 演示用：agent / 面板做过的动作，在业务页面侧也留痕（将来就是审计日志） -->
    <section class="activity">
      <h3>最近操作（来自 agent 面板）</h3>
      <ol>
        <li v-for="entry in activity" :key="entry.seq">
          <code>{{ entry.id }}</code>
          <span :class="entry.ok ? 'ok' : 'bad'">{{ entry.ok ? "成功" : "失败" }}</span>
          <span class="detail">{{ entry.detail }}</span>
        </li>
      </ol>
      <p v-if="!activity.length" class="empty">还没有操作。去右栏点一个动作试试。</p>
    </section>
  </section>

  <!-- 弹窗在 section 之外：它自己不能被 inert / aria-hidden 盖住 -->
  <EditDialog :order="editing" @save="saveEdit" @cancel="cancelEdit" />
</template>

<style scoped>
.row {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.table-wrap {
  max-height: 340px;
  overflow: auto;
  border: 1px solid #ddd;
}
.orders {
  width: 100%;
  border-collapse: collapse;
}
.orders th,
.orders td {
  border-bottom: 1px solid #eee;
  padding: 4px 8px;
  text-align: left;
}
.orders .note {
  color: #555;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.scoped {
  background: #e8f5e9;
}
.meta {
  color: #666;
}
.activity {
  margin-top: 16px;
}
.activity h3 {
  font-size: 14px;
  margin: 0 0 6px;
}
.activity ol {
  height: 320px;
  overflow: auto;
  margin: 0;
  padding: 8px 8px 8px 28px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 13px;
}
.activity li {
  margin-bottom: 2px;
}
.activity .ok {
  color: #2e7d32;
  margin: 0 6px;
}
.activity .bad {
  color: #c62828;
  margin: 0 6px;
}
.activity .detail {
  color: #888;
}
.activity .empty {
  color: #888;
  font-size: 13px;
}
</style>
