<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { activity, recordActivity } from "../data/activity";
import { makeOrders, STATUS_LABEL, STATUS_OPTIONS, type Order } from "../data/orders";
import { useAgentState, useAgentTool, usePling } from "@plingjs/vue";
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
const pendingCount = computed(() => orders.value.filter((order) => order.status === "pending").length);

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
 * 函数级工具（S15）的三个业务函数。
 *
 * 注意它们**没有对应任何按钮**：批量审批、导出、同步 CRM 是「一整套操作」，
 * 不是某一行上的那一下点击。右栏的对照按钮与 agent 调的是同一份实现 ——
 * 这正是函数级工具要解决的问题：没有 DOM 元素，也能被 agent 操作。
 */
function approveAllPending(): { approved: number; ids: string[] } {
  const targets = orders.value.filter((order) => order.status === "pending");
  for (const order of targets) order.status = "approved";
  if (targets.length > 0) {
    recordActivity("tool:approve_all_pending", true, `通过 ${targets.length} 条待审批订单`);
  }
  return { approved: targets.length, ids: targets.map((order) => order.id) };
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function download(name: string, content: string, type: string): void {
  // jsdom / 非浏览器环境没有 createObjectURL：导出仍然要返回「导出了什么」，
  // 只是不真的触发下载（测试也走这条路径）。
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return;
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const lastExport = ref<{ file: string; rows: number; format: string } | null>(null);
function exportOrdersCsv(format = "csv"): { rows: number; file: string; format: string } {
  const rows = sorted.value;
  const file = `orders.${format}`;
  if (format === "json") {
    download(file, JSON.stringify(rows, null, 2), "application/json");
  } else {
    const header = ["订单号", "客户", "金额", "状态", "备注"];
    const lines = rows.map((order) =>
      [order.id, order.customer, order.amount, STATUS_LABEL[order.status], order.note ?? ""].map(csvCell).join(","),
    );
    download(file, [header.join(","), ...lines].join("\n"), "text/csv;charset=utf-8");
  }
  lastExport.value = { file, rows: rows.length, format };
  recordActivity("tool:export_orders_csv", true, `导出 ${rows.length} 行到 ${file}`);
  return { rows: rows.length, file, format };
}

const lastSync = ref<{ synced: number; at: string } | null>(null);
function syncCrm(): { synced: number; at: string } {
  const at = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  lastSync.value = { synced: orders.value.length, at };
  recordActivity("tool:sync_crm", true, `同步 ${orders.value.length} 条订单到 CRM`);
  return { synced: orders.value.length, at };
}

/**
 * 接入函数级工具：**不需要新组件、不需要隐藏按钮**。
 * 三个声明就是我们希望 agent 能做的三件事；参数校验、权限、确认、审计、敏感值
 * 全部复用 `v-tool` 那条执行管线。
 */
useAgentTool({
  id: "approve_all_pending",
  desc: "批量通过当前所有待审批订单（可能不止一条）",
  kind: "write",
  available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单"),
  run: () => approveAllPending(),
});

useAgentTool({
  id: "export_orders_csv",
  desc: "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）",
  kind: "read",
  params: [
    { name: "format", label: "导出格式（默认 csv）", values: ["csv", "json"], optional: true },
  ],
  available: () => (sorted.value.length > 0 ? true : "当前筛选结果是空的，先清空筛选或调整条件"),
  run: (args) => exportOrdersCsv(String(args.format ?? "csv")),
});

useAgentTool({
  id: "sync_crm",
  desc: "把当前全部订单同步到 CRM（不改变页面上的订单状态）",
  kind: "write",
  run: () => syncCrm(),
});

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
    pending: pendingCount.value,
    lastExport: lastExport.value?.file ?? "",
    crmSynced: lastSync.value?.synced ?? 0,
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

    <div class="split">
      <!-- 容器级作用域：子元素里的 v-tool 自动继承；视口内元素自动激活，滚动探索动作自动生成 -->
      <div ref="wrap" class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }">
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

      <!--
        人类对照区：这三个按钮**没有 v-tool**，它们只是让人亲手验证「同一份业务函数」
        既可以从界面触发，也可以被 agent 通过函数级工具触发。agent 看到的动作只有
        useAgentTool 登记的那三条，不会因为这些按钮而多出 DOM 动作。
      -->
      <aside class="tools-panel" aria-label="函数级工具的人工对照">
        <h3>人工对照</h3>
        <p class="tools-panel__hint">
          不经过 agent，直接调用与 <code>useAgentTool</code> 相同的业务函数。
        </p>
        <button type="button" :disabled="pendingCount === 0" @click="approveAllPending()">
          通过全部待审批（{{ pendingCount }}）
        </button>
        <button type="button" :disabled="sorted.length === 0" @click="exportOrdersCsv('csv')">
          导出 CSV（{{ sorted.length }} 行）
        </button>
        <button type="button" @click="syncCrm()">同步 CRM</button>
        <p v-if="lastExport" class="tools-panel__readout">
          上次导出：{{ lastExport.file }}（{{ lastExport.rows }} 行）
        </p>
        <p v-if="lastSync" class="tools-panel__readout">
          上次同步：{{ lastSync.synced }} 条，{{ lastSync.at }}
        </p>
      </aside>
    </div>

    <p class="meta">
      共 {{ sorted.length }} 条；高亮行 = 此刻暴露给 agent 的行内动作。滚动这个区域，暴露范围会自动变化。
      右侧三个按钮与 agent 的工具共用实现，但没有 <code>v-tool</code>。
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
      <p v-if="!activity.length" class="empty">还没有操作。点右侧的对照按钮，或从右下角问助手。</p>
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
.split {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}
.split .table-wrap {
  flex: 1;
  min-width: 0;
}
.tools-panel {
  width: 220px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid #dbeafe;
  border-radius: 10px;
  background: #f8fbff;
}
.tools-panel h3 {
  margin: 0;
  font-size: 14px;
  color: #0f172a;
}
.tools-panel__hint {
  margin: 0 0 4px;
  color: #64748b;
  font-size: 12px;
  line-height: 1.6;
}
.tools-panel button {
  padding: 7px 9px;
  border: 1px solid #bfdbfe;
  border-radius: 7px;
  background: #fff;
  color: #0f172a;
  text-align: left;
  cursor: pointer;
}
.tools-panel button:hover:not(:disabled) {
  border-color: #2e9df7;
  background: #eff8ff;
}
.tools-panel button:disabled {
  color: #94a3b8;
  cursor: not-allowed;
  background: #f1f5f9;
}
.tools-panel__readout {
  margin: 4px 0 0;
  color: #475569;
  font-size: 12px;
  line-height: 1.5;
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
