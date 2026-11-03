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
 * 这一版（022）要证的正是这一条，见 `docs/TUTORIAL.md`。
 */
const ROW_H = 28; // 一行的高度：只用来算「第 N 条大概在哪个位置」，不需要像素级精确
const scrollOrders = {
  id: "scroll_orders",
  desc: "滚动订单列表：把第 N 条滚进可视区（列表是行结构，1 = 第一条）",
  params: [
    {
      name: "position",
      label: "滚到第几条，从 1 开始",
      type: "number" as const,
      // 上界是**动态**的：当前列表只剩 12 条时，第 30 条已经不存在了
      min: 1,
      max: () => Math.max(sorted.value.length, 1),
    },
  ],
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
 * 「把某个订单的备注改成指定内容」—— **一次业务操作**，8 步（023 的主角）。
 *
 * 为什么这 8 步应该是一条流程，而不是让 agent 自己一步步做：
 *
 *   1. **它是人做的一件事**。用户说的是「把 SO-1002 的备注改成约吃饭」，
 *      不是「先清筛选、再搜索、再回车、再开弹窗……」。让 agent 自己拼，
 *      就是 5 轮模型往返 —— 每一轮都可能跑偏，中途失败还常常**从第一步重来**
 *      （前两步又做了一遍：重复录单就是这么来的）。
 *   2. **它的顺序是写死的**。这几步之间的先后没有任何自由度，
 *      交给模型去猜只会多一种出错的方式。
 *   3. **收尾状态是它的一部分**。做完之后搜索框要清掉、回到全量列表 ——
 *      这样下一条指令不会被上一条的残留筛选坑到（022 教程里那个「列表被筛成 0 行」的坑）。
 *
 * 写法上只有三件新东西，都不是新语法：
 *   · `steps` 引用的是**已注册的动作 id**（和模型自己点的东西是同一批）；
 *   · `{{参数}}` 占位符把调用参数填进步骤里（`edit@order:{{orderId}}`）；
 *   · 需要「一个空值」这种占位符表达不了的参数时，`args` 可以写成函数（第 7 步就是）。
 *
 * 框架负责的（业务一行都不用写）：**逐步解析**（弹窗里的 `dialog_note` / `dialog_save`
 * 在弹窗打开之前根本不存在）、每步之后落定、整条流程**只确认一次**、**只取一份变更证据**、
 * 失败时说清做到第几步。
 */
const fillNote = {
  id: "fill_note",
  kind: "write" as const,
  desc: "把某个订单的备注改成指定内容（回到全量列表 → 搜索它 → 打开弹窗 → 填备注 → 保存 → 清掉搜索）",
  params: [
    { name: "orderId", label: "订单号，例如 SO-1002" },
    { name: "note", label: "要写进备注的文本" },
  ],
  steps: [
    { action: "set_status", args: { value: "all" }, desc: "把状态筛选清成「全部」" },
    { action: "search_query", args: { text: "{{orderId}}" }, desc: "在搜索框里输入订单号" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车执行搜索" },
    { action: "edit@order:{{orderId}}", desc: "打开这一行的编辑弹窗" },
    { action: "dialog_note", args: { text: "{{note}}" }, desc: "填上备注" },
    { action: "dialog_save", desc: "保存并关闭弹窗" },
    // 占位符**不接受空值**（`{{x}}` 缺值时会当场报错，而不是悄悄变成空字符串）——
    // 要清空一个输入框，就走函数这个逃生口。
    { action: "search_query", args: () => ({ text: "" }), desc: "清空搜索框" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车，回到全量列表" },
  ],
};

/**
 * 「删掉某个订单」—— 也是一条流程，但这次是**危险**的（`kind: "danger"`）。
 *
 * 和 `fill_note` 的两处差别值得对照着看：
 *   · 声明是 `danger` → 整条流程按 danger 对待，`approval` 变成 `ask-always`：
 *     每次都要人点头，而且**只批这一次**（「总是允许」对 danger 永远不给）。
 *     人看到的确认是「这一下会走 6 步」——一次业务操作问一次，不是 6 次。
 *   · 步骤里有不可逆的一步（`remove@order:`）→ 收尾还要把搜索清掉，
 *     否则下一条指令面对的是一张被搜空的列表（022 教程里那个坑）。
 *
 * 注意：这条流程的 `kind` 是**开发者声明的**，不是框架猜的。
 * 框架能静态解析出步骤里最严的那一档（比如步骤里明明白白写着 `remove@order:SO-1001`），
 * 但带占位符的步骤它解析不出来（那时 `{{orderId}}` 还是个空壳）——
 * 所以开发者声明 `danger` 是这条流程**最准确**的说法。
 */
const deleteOrder = {
  id: "delete_order",
  kind: "danger" as const,
  desc: "删掉某个订单（回到全量列表 → 搜索它 → 删除 → 清掉搜索）",
  params: [{ name: "orderId", label: "订单号，例如 SO-1001" }],
  steps: [
    { action: "set_status", args: { value: "all" }, desc: "把状态筛选清成「全部」" },
    { action: "search_query", args: { text: "{{orderId}}" }, desc: "搜索这个订单" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车执行搜索" },
    { action: "remove@order:{{orderId}}", desc: "删掉这一行（不可逆）" },
    { action: "search_query", args: () => ({ text: "" }), desc: "清空搜索框" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车，回到全量列表" },
  ],
};

/**
 * 「更新订单」—— S6b-1 的主角：一条流程的四个参数分别演示四种约束。
 *
 *   · `orderId`：**动态选项**（当前列表里真有哪些订单，客户名一起给模型看）
 *                + 正则（格式不对的 id 不应该发出去）
 *   · `status` ：静态值域（只有三种，编不出来）
 *   · `due`    ：日期格式（YYYY-MM-DD）
 *   · `note`   ：长度上限（20 个字符）
 *
 * 这些约束不是「给表单做校验」的重复劳动：模型看到的是同一份 schema，
 * 传错时**执行前**就会拿到一条能自救的错误（列出可选值 / 说明格式），不会走到弹窗里才发现。
 * `orderId` 的选项每次取快照都会重算 —— 删掉一条订单之后，它立刻从选项里消失。
 */
const updateOrder = {
  id: "update_order",
  kind: "write" as const,
  desc: "更新订单的状态、预计回款日与备注（回到全量列表 → 搜索 → 打开弹窗 → 逐项填写 → 保存 → 清掉搜索）",
  params: [
    {
      name: "orderId",
      label: "订单号，例如 SO-1002",
      pattern: /^SO-\d{4}$/,
      options: () => orders.value.map((order) => ({ value: order.id, label: order.customer })),
    },
    {
      name: "status",
      label: "订单状态（pending 待审批 / approved 已通过 / rejected 已驳回）",
      values: ["pending", "approved", "rejected"],
    },
    {
      name: "due",
      label: "预计回款日，格式 YYYY-MM-DD（例如 2026-11-30）",
      format: "date" as const,
    },
    { name: "note", label: "备注，最多 20 个字符", maxLength: 20 },
  ],
  steps: [
    { action: "set_status", args: { value: "all" }, desc: "把状态筛选清成「全部」" },
    { action: "search_query", args: { text: "{{orderId}}" }, desc: "在搜索框里输入订单号" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车执行搜索" },
    { action: "edit@order:{{orderId}}", desc: "打开这一行的编辑弹窗" },
    { action: "dialog_status", args: { value: "{{status}}" }, desc: "选择订单状态" },
    { action: "dialog_due", args: { text: "{{due}}" }, desc: "填写预计回款日" },
    { action: "dialog_note", args: { text: "{{note}}" }, desc: "填写备注" },
    { action: "dialog_save", desc: "保存并关闭弹窗" },
    { action: "search_query", args: () => ({ text: "" }), desc: "清空搜索框" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车，回到全量列表" },
  ],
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
function saveEdit(note: string, nextStatus: Order["status"], due: string): void {
  const order = editing.value;
  if (!order) return;
  // 只在真的变了的时候写：没动过的字段不该出现在变更证据里
  const nextNote = note.trim();
  const nextDue = due.trim();
  if (order.note !== nextNote) order.note = nextNote;
  if (order.status !== nextStatus) order.status = nextStatus;
  if ((order.due ?? "") !== nextDue) order.due = nextDue || undefined;
  recordActivity(
    `edit@order:${order.id}`,
    true,
    `状态 → ${STATUS_LABEL[order.status]}；回款日 ${order.due || "(空)"}；备注「${order.note || "(空)"}」`,
  );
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
  <!--
    `v-tool="[fillNote, deleteOrder, updateOrder]"` —— 三条流程都挂在这里（023 的两条 + 024 的带约束流程）。
    复合动作挂在**哪个元素**上不重要（它不模拟点击，编排才是它的实现）：
    这里挂在 section 上，意思是「这个页面提供这几条流程」。
  -->
  <section
    class="admin"
    :inert="editing ? true : undefined"
    :aria-hidden="editing ? 'true' : undefined"
    v-tool="[fillNote, deleteOrder, updateOrder]"
  >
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
    · v-tool   —— 业务自己的「滚到第 N 条」（022 新增的唯一一处声明）。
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
            <th>回款日</th>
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
            <td class="due">{{ order.due || "—" }}</td>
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
      共 {{ sorted.length }} 条；高亮行 = 此刻暴露给 agent 的行内动作。滚动这个区域，暴露范围会自动变化。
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
