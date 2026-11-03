<script setup lang="ts">
/**
 * 案例 025 的业务页面：工单工作台。
 *
 * S6b-2 的主张：**复杂控件不需要各造一个原语**。
 *
 *   · hover         → 唯一新加的浏览器原语（菜单靠 mouseenter 展开）
 *   · 拖拽          → 人工拖拽与 agent 的「选中 → 放入」调用**同一个 moveTicket**
 *   · 上传          → 浏览器不允许脚本改 file input；agent 走业务注入的 attach_file
 *   · 日期选择器    → open → 年 → 月 → 日 → confirm，五步序列
 *   · 图表点选      → 一条带参数的 select_chart_point，而不是 N 个动作
 *
 * 所有序列都写成 `steps`。对模型它们是 1 个 tool；内部仍然逐步解析、逐步过闸门。
 */
import { computed, ref } from "vue";
import {
  COLUMNS,
  MONTHLY,
  MONTHS,
  YEARS,
  daysInMonth,
  makeTickets,
  type Ticket,
  type TicketColumn,
} from "../data/tickets";
import { failNextDayPick } from "../data/demo-flags";

const tickets = ref<Ticket[]>(makeTickets());
const selectedId = ref(tickets.value[0]!.id);
const selected = computed<Ticket>(
  () => tickets.value.find((ticket) => ticket.id === selectedId.value) ?? tickets.value[0]!,
);
const visibleTickets = computed(() => tickets.value.filter((ticket) => !ticket.archived));

const menuOpen = ref(false);
const dueOpen = ref(false);
const uploadOpen = ref(false);
const chartMonth = ref<number | null>(null);
const monthDetailOpen = ref(false);

const draftYear = ref("2026");
const draftMonth = ref("11");
const draftDay = ref(30);
const days = computed(() => daysInMonth(draftYear.value, draftMonth.value));
const draftDue = computed(
  () => `${draftYear.value}-${draftMonth.value.padStart(2, "0")}-${String(draftDay.value).padStart(2, "0")}`,
);
const chartSelected = computed(() => MONTHLY.find((point) => point.month === chartMonth.value) ?? null);

function ticketsIn(column: TicketColumn): Ticket[] {
  return visibleTickets.value.filter((ticket) => ticket.column === column);
}

function selectTicket(id: string): void {
  if (tickets.value.some((ticket) => ticket.id === id)) selectedId.value = id;
}

/** 拖拽与 agent 的放入动作都走这里 —— 三个调用方，一份业务实现 */
function moveTicket(id: string, column: TicketColumn): void {
  const ticket = tickets.value.find((item) => item.id === id);
  if (!ticket || ticket.archived) return;
  ticket.column = column;
  selectedId.value = ticket.id;
}

let dragging: string | null = null;
function dragStart(event: DragEvent, id: string): void {
  dragging = id;
  event.dataTransfer?.setData("text/plain", id);
}
function dropOn(column: TicketColumn): void {
  if (dragging) moveTicket(dragging, column);
  dragging = null;
}

function openDue(): void {
  const current = selected.value.due?.split("-");
  if (current?.length === 3) {
    draftYear.value = current[0]!;
    draftMonth.value = String(Number(current[1]));
    draftDay.value = Number(current[2]);
  }
  dueOpen.value = true;
}
function selectDay(day: number): void {
  if (failNextDayPick.value) {
    failNextDayPick.value = false;
    throw new Error("日历服务抖了一下（演示：这一次失败，续跑会成功）");
  }
  if (day >= 1 && day <= days.value) draftDay.value = day;
}
function confirmDue(): void {
  selected.value.due = draftDue.value;
  dueOpen.value = false;
}
function cancelDue(): void {
  dueOpen.value = false;
}

function addAttachment(name: string, size = 1024): void {
  selected.value.attachments.push({ name, size, uploaded: false });
}
function onFile(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) addAttachment(file.name, file.size);
}
function confirmUpload(): void {
  for (const attachment of selected.value.attachments) attachment.uploaded = true;
  uploadOpen.value = false;
}

function archiveSelected(): void {
  selected.value.archived = true;
  menuOpen.value = false;
}
function printSelected(): void {
  selected.value.printed += 1;
  menuOpen.value = false;
}

function selectMonth(month: number): void {
  chartMonth.value = month;
  monthDetailOpen.value = false;
}

/** 选中一张卡片：只改「当前查看对象」，不改业务数据 → read */
const selectTicketAction = {
  id: "select_ticket",
  kind: "read" as const,
  desc: "选中一张工单卡片（只改变当前查看对象，不改业务数据）",
  params: [
    {
      name: "ticket",
      label: "工单",
      options: () =>
        visibleTickets.value.map((ticket) => ({
          value: ticket.id,
          label: `${ticket.title}（${ticket.customer}）`,
        })),
    },
  ],
  run: (args: Record<string, unknown>) => selectTicket(String(args.ticket)),
};

/** 放进一列：和人工拖拽的 drop 调同一个 moveTicket */
const dropColumnAction = {
  id: "drop_into_column",
  kind: "write" as const,
  desc: "把当前选中的工单放进指定列",
  params: [{ name: "column", label: "目标列", values: COLUMNS.map((column) => column.id) }],
  available: () =>
    selected.value.archived ? "当前工单已归档，先选另一张" : true,
  run: (args: Record<string, unknown>) => moveTicket(selected.value.id, args.column as TicketColumn),
};

/** 拖拽的 agent 路径：选中 → 放入（两条动作，不是模拟 pointer 手势） */
const moveTicketFlow = {
  id: "move_ticket",
  kind: "write" as const,
  desc: "把一张工单移到指定列（选中 → 放入；和人工拖拽调用同一个移动函数）",
  params: [
    {
      name: "ticket",
      label: "工单",
      options: () =>
        visibleTickets.value.map((ticket) => ({
          value: ticket.id,
          label: `${ticket.title}（${ticket.customer}）`,
        })),
    },
    { name: "column", label: "目标列", values: COLUMNS.map((column) => column.id) },
  ],
  steps: [
    { action: "select_ticket", args: { ticket: "{{ticket}}" }, desc: "选中这张工单" },
    { action: "drop_into_column", args: { column: "{{column}}" }, desc: "放进目标列" },
  ],
};

/** hover：菜单项在菜单打开之前根本不存在（逐步解析的又一个例子） */
const openMoreMenu = {
  id: "open_more_menu",
  kind: "read" as const,
  desc: "把指针移到「更多」上，展开菜单（hover）",
  action: "hover" as const,
};

const archiveCurrentFlow = {
  id: "archive_current",
  kind: "write" as const,
  desc: "归档当前工单（hover 展开更多 → 点归档；归档后从看板消失）",
  steps: [
    { action: "open_more_menu", desc: "把指针移到「更多」上" },
    { action: "archive_ticket", desc: "点菜单里的「归档工单」" },
  ],
};

const printCurrentFlow = {
  id: "print_current",
  kind: "write" as const,
  desc: "打印当前工单的发票（hover 展开更多 → 点打印）",
  steps: [
    { action: "open_more_menu", desc: "把指针移到「更多」上" },
    { action: "print_invoice", desc: "点菜单里的「打印发票」" },
  ],
};

const pickDueDay = {
  id: "due_day",
  kind: "write" as const,
  desc: "在日历里选择「日」",
  params: [{ name: "day", label: "几号", type: "number" as const, min: 1, max: () => days.value }],
  run: (args: Record<string, unknown>) => selectDay(Number(args.day)),
};

const setDueFlow = {
  id: "set_due_date",
  kind: "write" as const,
  desc: "把当前工单的回款日设为指定日期（打开 → 年 → 月 → 日 → 确认）",
  params: [
    { name: "year", label: "年", values: YEARS },
    { name: "month", label: "月", values: MONTHS },
    { name: "day", label: "日", type: "number" as const, min: 1, max: 31 },
  ],
  steps: [
    { action: "open_due_picker", desc: "打开日期选择器" },
    { action: "due_year", args: { value: "{{year}}" }, desc: "选择年份" },
    { action: "due_month", args: { value: "{{month}}" }, desc: "选择月份" },
    // 选日可能是网络请求；示例里把它声明成幂等的，允许失败后从这一步重试。
    { action: "due_day", args: { day: "{{day}}" }, desc: "选择日", idempotent: true },
    { action: "due_confirm", desc: "确认回款日" },
  ],
};

/**
 * 上传：浏览器安全模型不允许脚本给 `<input type=file>` 赋值。
 * 所以 agent 这条路径不是「模拟选文件」，而是业务注入的 `attach_file`
 * （真实项目里这里会调用上传接口 / 文件选择桥）。人工仍然可以用原生 input。
 */
const attachFile = {
  id: "attach_file",
  kind: "write" as const,
  desc: "把一份附件挂到当前工单（业务注入：不模拟 file input）",
  params: [
    {
      name: "name",
      label: "文件名，例如 invoice.pdf",
      minLength: 1,
      maxLength: 60,
      pattern: /^[^/\\]+$/,
    },
    {
      name: "size",
      label: "字节数（可选）",
      type: "number" as const,
      min: 1,
      max: 50 * 1024 * 1024,
      optional: true,
    },
  ],
  run: (args: Record<string, unknown>) => addAttachment(String(args.name), Number(args.size ?? 1024)),
};

const uploadFlow = {
  id: "upload_attachment",
  kind: "write" as const,
  desc: "给当前工单上传一份附件（打开面板 → 挂上文件 → 确认）",
  params: [{ name: "name", label: "文件名，例如 invoice.pdf", minLength: 1, maxLength: 60 }],
  steps: [
    { action: "open_upload_panel", desc: "打开上传面板" },
    { action: "attach_file", args: { name: "{{name}}" }, desc: "把文件挂到工单上" },
    { action: "upload_confirm", desc: "确认上传" },
  ],
};

const selectChartPoint = {
  id: "select_chart_point",
  kind: "read" as const,
  desc: "点选图表里的某个月份",
  params: [
    {
      name: "month",
      label: "月份",
      type: "number" as const,
      options: () =>
        MONTHLY.map((point) => ({ value: point.month, label: `${point.label}（¥${point.amount}）` })),
    },
  ],
  run: (args: Record<string, unknown>) => selectMonth(Number(args.month)),
};

const inspectMonthFlow = {
  id: "inspect_month",
  kind: "read" as const,
  desc: "查看某个月的金额明细（点图表 → 打开明细）",
  params: [
    {
      name: "month",
      label: "月份",
      type: "number" as const,
      options: () =>
        MONTHLY.map((point) => ({ value: point.month, label: `${point.label}（¥${point.amount}）` })),
    },
  ],
  steps: [
    { action: "select_chart_point", args: { month: "{{month}}" }, desc: "点选这个月的柱子" },
    { action: "open_month_detail", desc: "打开这个月的明细" },
  ],
};
</script>

<template>
  <main class="workspace">
    <header class="workspace__head">
      <h1>工单工作台</h1>
      <p>S6b-2：hover / 拖拽 / 上传 / 日期选择器 / 图表点选，全部是「动作 + 序列」。</p>
    </header>

    <div class="workspace__grid">
      <section class="board" v-tool="[selectTicketAction, dropColumnAction, moveTicketFlow]">
        <h2>工单看板</h2>
        <p class="hint">人工可以拖拽；agent 走「选中 → 放入」两步（和拖拽调用同一个 moveTicket）。</p>
        <div class="columns">
          <div
            v-for="column in COLUMNS"
            :key="column.id"
            class="column"
            :data-column="column.id"
            @dragover.prevent
            @drop="dropOn(column.id)"
          >
            <h3>{{ column.label }} <span>{{ ticketsIn(column.id).length }}</span></h3>
            <article
              v-for="ticket in ticketsIn(column.id)"
              :key="ticket.id"
              class="card"
              :class="{ 'is-selected': ticket.id === selected.id }"
              :data-ticket="ticket.id"
              v-record="ticket"
              draggable="true"
              @dragstart="dragStart($event, ticket.id)"
              @click="selectTicket(ticket.id)"
            >
              <strong>{{ ticket.title }}</strong>
              <span>{{ ticket.customer }} · ¥{{ ticket.amount }}</span>
            </article>
            <p v-if="!ticketsIn(column.id).length" class="empty">（空）</p>
          </div>
        </div>
      </section>

      <section
        class="detail"
        v-tool="[archiveCurrentFlow, printCurrentFlow, setDueFlow, uploadFlow, inspectMonthFlow]"
        :data-selected="selected.id"
        v-record="selected"
      >
        <div class="detail__head">
          <div>
            <h2>{{ selected.title }}</h2>
            <p><code>{{ selected.id }}</code> · {{ selected.customer }} · ¥{{ selected.amount }} · {{ selected.column }}</p>
            <p v-if="selected.archived" class="archived">已归档（卡片已从看板移除）</p>
          </div>
          <div class="more" @mouseleave="menuOpen = false">
            <button
              id="more"
              type="button"
              v-tool="{ id: 'open_more_menu', desc: '把指针移到「更多」上，展开菜单', action: 'hover', kind: 'read' }"
              @mouseenter="menuOpen = true"
              @click="menuOpen = !menuOpen"
            >更多</button>
            <div v-if="menuOpen" class="menu">
              <button
                id="archive"
                type="button"
                v-tool="{ id: 'archive_ticket', desc: '归档当前工单（从看板移除）', kind: 'write' }"
                @click="archiveSelected"
              >归档工单</button>
              <button
                id="print"
                type="button"
                v-tool="{ id: 'print_invoice', desc: '打印当前工单的发票', kind: 'write' }"
                @click="printSelected"
              >打印发票</button>
            </div>
          </div>
        </div>

        <p class="readout">
          回款日：<b>{{ selected.due ?? '—' }}</b> · 附件：<b>{{ selected.attachments.length }}</b> ·
          已打印：<b>{{ selected.printed }}</b> 次
        </p>

        <section class="block">
          <h3>回款日（日期选择器）</h3>
          <label class="demo-toggle">
            <input v-model="failNextDayPick" type="checkbox" />
            下一次选「日」故意失败（演示续跑）
          </label>
          <button
            id="due-open"
            type="button"
            v-tool="{ id: 'open_due_picker', desc: '打开回款日选择器', kind: 'read' }"
            @click="openDue"
          >{{ selected.due ?? '选择日期' }}</button>
          <div v-if="dueOpen" class="picker">
            <div class="picker__row">
              <select
                v-model="draftYear"
                aria-label="年"
                v-tool="{ id: 'due_year', action: 'select', desc: '选择年份', params: [{ name: 'value', label: '年份', values: YEARS }] }"
              >
                <option v-for="year in YEARS" :key="year" :value="year">{{ year }} 年</option>
              </select>
              <select
                v-model="draftMonth"
                aria-label="月"
                v-tool="{ id: 'due_month', action: 'select', desc: '选择月份', params: [{ name: 'value', label: '月份', values: MONTHS }] }"
              >
                <option v-for="month in MONTHS" :key="month" :value="month">{{ month }} 月</option>
              </select>
            </div>
            <div class="days" v-tool="pickDueDay">
              <button
                v-for="day in days"
                :key="day"
                type="button"
                class="day"
                :class="{ 'is-active': day === draftDay }"
                @click="selectDay(day)"
              >{{ day }}</button>
            </div>
            <div class="picker__row">
              <span>已选：<b>{{ draftDue }}</b></span>
              <button
                id="due-confirm"
                type="button"
                v-tool="{ id: 'due_confirm', desc: '确认回款日' }"
                @click="confirmDue"
              >确认</button>
              <button
                id="due-cancel"
                type="button"
                v-tool="{ id: 'due_cancel', desc: '取消日期选择' }"
                @click="cancelDue"
              >取消</button>
            </div>
          </div>
        </section>

        <section class="block">
          <h3>附件（上传）</h3>
          <button
            id="upload-open"
            type="button"
            v-tool="{ id: 'open_upload_panel', desc: '打开附件上传面板', kind: 'read' }"
            @click="uploadOpen = true"
          >上传附件</button>
          <div v-if="uploadOpen" class="upload" v-tool="attachFile">
            <input type="file" aria-label="选择附件（人工路径）" @change="onFile" />
            <p class="hint">
              agent 不走 file input：它调用 <code>attach_file</code>（业务注入），
              真项目在这里接上传接口。浏览器不允许脚本伪造文件选择。
            </p>
            <button
              id="upload-confirm"
              type="button"
              v-tool="{ id: 'upload_confirm', desc: '确认上传' }"
              @click="confirmUpload"
            >确认上传</button>
            <button
              id="upload-cancel"
              type="button"
              v-tool="{ id: 'upload_cancel', desc: '取消上传' }"
              @click="uploadOpen = false"
            >取消</button>
          </div>
          <ul class="attachments">
            <li v-for="attachment in selected.attachments" :key="attachment.name">
              {{ attachment.name }}（{{ attachment.size }} B）<span>{{ attachment.uploaded ? '已上传' : '待上传' }}</span>
            </li>
            <li v-if="!selected.attachments.length" class="empty">还没有附件</li>
          </ul>
        </section>

        <section class="block">
          <h3>近六个月金额（图表点选）</h3>
          <div class="chart" v-tool="selectChartPoint">
            <button
              v-for="point in MONTHLY"
              :key="point.month"
              type="button"
              class="bar"
              :class="{ 'is-active': chartMonth === point.month }"
              :style="{ height: `${Math.round(point.amount / 260)}px` }"
              :data-month="point.month"
              :title="`${point.label} ¥${point.amount}`"
              @click="selectMonth(point.month)"
            >
              <span>{{ point.label }}</span>
            </button>
          </div>
          <button
            v-if="chartMonth !== null"
            id="month-detail"
            type="button"
            v-tool="{ id: 'open_month_detail', desc: '打开所选月份的金额明细', kind: 'read' }"
            @click="monthDetailOpen = true"
          >查看 {{ chartMonth }} 月明细</button>
          <p v-if="monthDetailOpen && chartSelected" class="detail-box">
            {{ chartSelected.label }}：¥{{ chartSelected.amount }}（{{ chartSelected.amount >= 20000 ? '高于' : '低于' }} 2 万）
          </p>
        </section>
      </section>
    </div>
  </main>
</template>

<style scoped>
.workspace { padding: 24px; font-family: system-ui, sans-serif; color: #0f172a; }
.workspace__head h1 { margin: 0 0 4px; font-size: 22px; }
.workspace__head p { margin: 0 0 18px; color: #64748b; font-size: 13px; }
.workspace__grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 18px; align-items: start; }
.board, .detail { border: 1px solid #dbe4f0; border-radius: 12px; padding: 16px; background: #fff; }
.board h2, .detail h2 { margin: 0 0 8px; font-size: 16px; }
.columns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.column { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 9px; padding: 8px; min-height: 160px; }
.column h3 { margin: 0 0 8px; font-size: 13px; color: #475569; }
.column h3 span { color: #94a3b8; font-weight: 400; }
.card { display: flex; flex-direction: column; gap: 3px; padding: 8px; margin-bottom: 7px; border: 1px solid #dbe4f0; border-radius: 8px; background: #fff; cursor: grab; font-size: 12px; }
.card strong { font-size: 12px; }
.card span { color: #64748b; }
.card.is-selected { border-color: #2e9df7; box-shadow: 0 0 0 2px rgba(46, 157, 247, 0.15); }
.more { position: relative; }
.menu { position: absolute; right: 0; top: 30px; z-index: 2; display: flex; flex-direction: column; gap: 4px; padding: 6px; border: 1px solid #dbe4f0; border-radius: 8px; background: #fff; box-shadow: 0 8px 20px rgba(15, 23, 42, 0.12); }
.menu button { white-space: nowrap; }
.detail__head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.detail__head p { margin: 2px 0; color: #64748b; font-size: 12px; }
.archived { color: #b45309 !important; }
.readout { padding: 8px 10px; border-radius: 8px; background: #f1f5f9; font-size: 12px; }
.block { margin-top: 16px; padding-top: 12px; border-top: 1px solid #e2e8f0; }
.block h3 { margin: 0 0 8px; font-size: 13px; }
.picker, .upload { margin-top: 8px; padding: 10px; border: 1px solid #dbe4f0; border-radius: 9px; background: #f8fafc; }
.demo-toggle { display: flex; align-items: center; gap: 6px; margin: 4px 0 8px; color: #64748b; font-size: 11px; }
.picker__row { display: flex; gap: 8px; align-items: center; margin: 6px 0; }
.days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin: 8px 0; }
.day { padding: 4px 0; border: 1px solid #dbe4f0; border-radius: 6px; background: #fff; font-size: 11px; }
.day.is-active { border-color: #2e9df7; background: #e8f5fe; }
.attachments { margin: 8px 0 0; padding-left: 18px; font-size: 12px; color: #475569; }
.attachments span { margin-left: 6px; color: #2e9df7; }
.chart { display: flex; align-items: flex-end; gap: 8px; height: 120px; padding: 10px; border: 1px solid #dbe4f0; border-radius: 9px; background: #f8fafc; }
.bar { width: 42px; border: 0; border-radius: 5px 5px 0 0; background: #bfe3fb; color: #0f172a; font-size: 10px; display: flex; align-items: flex-end; justify-content: center; }
.bar span { transform: translateY(15px); }
.bar.is-active { background: #2e9df7; color: #fff; }
.detail-box { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: #e8f5fe; font-size: 12px; }
.hint { margin: 0; color: #94a3b8; font-size: 11px; line-height: 1.6; }
.empty { color: #94a3b8; font-size: 11px; }
button { padding: 5px 10px; border: 1px solid #cbd5e1; border-radius: 7px; background: #fff; font-size: 12px; cursor: pointer; }
button:hover { border-color: #2e9df7; }
input[type="file"] { font-size: 11px; }
</style>
