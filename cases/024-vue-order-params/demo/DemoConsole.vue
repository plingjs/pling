<script setup lang="ts">
/**
 * **演示控制台**（demo 专用：既不是框架代码，也不是业务代码）。
 *
 * 这里放的都是「讲课用的读数」：模型此刻看到的状态、哪些动作存在但不可用、
 * 业务侧自己的审计日志、确认闸门的开关。真正的产品界面里这些都不该有 ——
 * 业务只需要一个 `<AgentDock />`，用户只需要那个浮窗。
 *
 * 同一个道理：这份文件可以直接删掉，业务页面一行都不用改。
 */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { pendingCount } from "@plingjs/core";
import { usePling } from "@plingjs/vue";
import { activity } from "../src/data/activity";

/** 确认闸门开关由外层持有（浮窗要读它）—— 控制台只负责把它摆出来 */
const props = defineProps<{ gateEnabled: boolean }>();
const emit = defineEmits<{ "update:gateEnabled": [enabled: boolean] }>();

const pi = usePling();
const open = ref(true);

/** 状态不是响应式对象：靠注册表的变更信号把「模型看到的那份状态」接进依赖追踪 */
const tick = ref(0);
const off = pi.registry.onChange(() => {
  tick.value += 1;
});
onUnmounted(off);

/** 展示给开发者看：和模型系统消息里 <page_data> 的内容是同一份 */
const stateJson = computed(() => {
  void tick.value;
  return JSON.stringify(pi.registry.snapshot().state);
});

/** 同一份快照里的「存在但此刻不可用」—— 肉眼确认层叠判定的地方（模型看到的就是它） */
const unavailableCount = computed(() => {
  void tick.value;
  return pi.registry.snapshot().unavailableTotal;
});
const unavailableText = computed(() => {
  void tick.value;
  const items = pi.registry.snapshot().unavailable;
  if (!items.length) return "（没有）";
  return items.map((item) => `${item.id}：${item.reason ?? "此刻不可用"}`).join("；");
});

const recentAudit = computed(() => activity.slice(0, 8));

/**
 * S4b 的读数：**页面还在动吗**。
 *
 * 「动」的定义是框架自己的那本账（`@plingjs/core` 的 pendingCount）：滚动观察器在滚动期间登记，
 * 安静 120ms 后注销（`@plingjs/vue` 的 `scroll.ts`）。`settle` 就是等这本账归零才去取快照 ——
 * 所以这一行说「不」，才代表「现在取到的快照是终态」。
 *
 * 轮询而不是订阅：这是个演示读数，60ms 一次的代价可以忽略，也不想去动框架的订阅面。
 */
const moving = ref(false);
let poll: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  poll = setInterval(() => {
    moving.value = pendingCount() > 0;
  }, 60);
});
onUnmounted(() => {
  if (poll) clearInterval(poll);
});

/**
 * S4b 的读数：**快照里的行内动作覆盖到第几行**。
 *
 * 直接用快照算，而不是另算一遍几何：这一行显示的就是模型此刻看到的东西
 * （`approve@order:*` 只对「此刻可见」的行存在 —— 见 scope.ts 的几何判定）。
 * 行号从 `records` 取（那一份是按 DOM 顺序排的），所以滚一下这里就会跟着跳。
 */
const coveredRows = computed(() => {
  void tick.value;
  const snapshot = pi.registry.snapshot();
  const order = snapshot.records.map((record) => record.id);
  const covered = new Set(
    snapshot.actions
      .filter((action) => action.id.startsWith("approve@order:"))
      .map((action) => action.id.slice("approve@order:".length)),
  );
  const rows = order.map((id, index) => (covered.has(id) ? index + 1 : 0)).filter((row) => row > 0);
  if (!rows.length) return "（此刻没有行内动作）";
  return `第 ${Math.min(...rows)}–${Math.max(...rows)} 条（${covered.size} 个行内动作）`;
});

/**
 * S6a 的读数：**复合动作**（对模型是 1 个 tool，内部 N 步）。
 *
 * 这里读的就是快照里的 `flowSteps` —— 也就是模型在清单里看到的那个 `流程: N 步` 标签。
 * `steps` 是开发者的实现细节，模型只知道「这一条会自己走几段」（见 `@plingjs/core` 的 registry）。
 */
const flows = computed(() => {
  void tick.value;
  return pi.registry.snapshot().actions.filter((action) => action.flowSteps);
});

/**
 * S6b-1 的读数：**带约束的参数**。
 *
 * 直接读快照里的 `params` —— 也就是模型拿到的工具 schema。
 * 动态选项已经在这一刻求过值（订单删掉之后，这里的「N 项」会跟着变小）。
 */
const paramsText = computed(() => {
  void tick.value;
  const rows: string[] = [];
  for (const action of pi.registry.snapshot().actions) {
    const properties = (action.params.properties ?? {}) as Record<string, Record<string, unknown>>;
    const parts: string[] = [];
    for (const [name, rule] of Object.entries(properties)) {
      const bits: string[] = [];
      if (Array.isArray(rule.enum)) bits.push(`${rule.enum.length} 项`);
      if (rule.minimum !== undefined || rule.maximum !== undefined) {
        bits.push(`${rule.minimum ?? "…"}–${rule.maximum ?? "…"}`);
      }
      if (rule.maxLength !== undefined) bits.push(`≤${rule.maxLength} 字`);
      if (rule.minLength !== undefined) bits.push(`≥${rule.minLength} 字`);
      if (rule.pattern) bits.push("格式");
      if (rule.format === "date") bits.push("真实日期");
      if (bits.length) parts.push(`${name}:${bits.join("/")}`);
    }
    if (parts.length) rows.push(`${action.id}（${parts.join("；")}）`);
  }
  return rows;
});

/** 016 的主角：`v-record` 登记的行数据 —— 模型看到的字段就是这些 */
const records = computed(() => {
  void tick.value;
  return pi.registry.snapshot().records;
});
const recordsTotal = computed(() => {
  void tick.value;
  return pi.registry.snapshot().recordsTotal;
});
const recordsText = computed(() => {
  const shown = records.value.slice(0, 3).map((record) => {
    const fields = Object.entries(record.fields)
      .map(([key, value]) => `${key} ${typeof value === "string" ? value : JSON.stringify(value)}`)
      .join(" / ");
    return `${record.id}：${fields}`;
  });
  if (!shown.length) return "";
  return shown.join("；") + (records.value.length > 3 ? "；…" : "");
});

function toggleGate(event: Event): void {
  emit("update:gateEnabled", (event.target as HTMLInputElement).checked);
}
</script>

<template>
  <aside class="console" :class="{ 'is-closed': !open }" aria-label="演示控制台">
    <header class="console__bar">
      <strong>演示控制台</strong>
      <span class="console__tag">不是框架，也不是业务页面</span>
      <label class="console__gate" title="打开后：写动作第一次会弹确认，danger 永远只批本次">
        <input type="checkbox" :checked="props.gateEnabled" @change="toggleGate" />
        确认闸门
      </label>
      <button type="button" @click="open = !open">{{ open ? "收起" : "展开" }}</button>
    </header>

    <div v-if="open" class="console__body">
      <p class="console__row">
        <span>模型此刻看到的状态：</span><code>{{ stateJson }}</code>
      </p>
      <p class="console__row">
        <span>模型看到的行数据（此处 {{ records.length }} 条 / 共 {{ recordsTotal }} 条）：</span>
        <code v-if="recordsText">{{ recordsText }}</code>
        <code v-else class="missing">（还没有）在 v-for 的那一行加 v-record="row"，模型就能读到字段</code>
      </p>

      <p class="console__row">
        <span>复合动作（1 个 tool / N 步）：</span>
        <code v-if="flows.length">{{ flows.map((item) => `${item.id} (flow:${item.flowSteps} steps / ${item.kind})`).join("；") }}</code>
        <code v-else class="missing">（没有）在 v-tool 里写 steps 就会登记成一条流程</code>
      </p>

      <p class="console__row">
        <span>带约束的参数（模型看到的 schema）：</span>
        <code v-if="paramsText.length">{{ paramsText.join("；") }}</code>
        <code v-else class="missing">（没有）给 params 加 values / options / min / max / maxLength / pattern</code>
      </p>

      <p class="console__row">
        <span>此刻「存在但不可用」的动作（{{ unavailableCount }} 个）：</span>
        <code>{{ unavailableText }}</code>
      </p>

      <!-- S4b：滚动是异步的 —— 这两行是「settle 到底在等什么」的可视化 -->
      <p class="console__row">
        <span>页面此刻在动吗（滚动 / 动画）：</span>
        <code :class="{ moving }">{{ moving ? "在动 —— 此刻取快照 = 滚动途中" : "静止 —— 此刻取快照 = 终态" }}</code>
      </p>
      <p class="console__row">
        <span>快照里的行内动作覆盖：</span>
        <code>{{ coveredRows }}</code>
      </p>

      <section class="console__audit">
        <h4>业务侧自己的审计日志（{{ activity.length }} 条）</h4>
        <ol>
          <li v-for="entry in recentAudit" :key="entry.seq">
            <code>{{ entry.id }}</code>
            <span :class="entry.ok ? 'ok' : 'bad'">{{ entry.ok ? "成功" : "失败" }}</span>
            <span class="detail">{{ entry.detail }}</span>
          </li>
          <li v-if="!recentAudit.length" class="empty">还没有动作。</li>
        </ol>
        <p class="console__note">
          和浮窗「最近操作」看到的是同一批动作：那是**框架**从会话事件流里读出来的，
          这一份是**业务**自己 `recordActivity` 记的 —— 各记各的，业务想上报 / 落库就接这里。
        </p>
      </section>

      <p class="console__hint">
        「试一句」的按钮在右下角浮窗里（框架的 `<code>quick</code>`）：点一下等于把那句话说出去。
        浮窗里两个页签 —— 对话、最近操作。打开某一行的编辑弹窗后，底下整片页面的动作都会从清单里消失
        （被 inert 盖住），上面那行读数就是「哪些动作此刻用不了、为什么」—— 只留一个代表，不重复报同一类。
        行内动作只暴露给此刻可见的行，所以「审批 / 删除某一行」会先搜索把它带进可见区 ——
        或者像上面那条任务一样，用容器上的 <code>scroll_orders</code> 滚过去（业务自己给的一条滚动动作，
        声明方式和其他动作一模一样，<code>run</code> 里也没有任何「等滚动结束」的代码）。
        S4b 要证的就是这一条：滚动期间上面那行读数会变成「在动」，而框架的 <code>settle</code> 会等它变回
        「静止」再去取快照 —— 少了这一步（旧的「一帧」），滚下去的动作就会漏掉、变更证据也会误报「没观察变化」。
        输入里带上订单号（如「删除 SO-1030」）会替换脚本里的目标 —— 脚本模型读不懂语义，只能做参数替换。
        上面那行 <b>复合动作</b> 是 023 的东西：<code>steps</code> 写在 <code>v-tool</code> 里，
        对模型就是 1 个 tool（标签是 <code>流程: N 步</code>），内部按顺序走几步 —— 于是
        「备份 / 准备动作 / 收尾」都能算进**同一次**业务操作：一次确认、一份变更证据、失败时说清做到第几步。
        把「确认闸门」打开再点那条流程任务，看它是**问一次**（而不是问 8 次）。
        024 的新东西是上面那行 <b>带约束的参数</b>：<code>update_order</code> 的订单号是**动态选项**（当前真有哪些订单），
        状态只有三种，回款日必须匹配 <code>YYYY-MM-DD</code>，备注最多 20 字 —— 模型传错时执行前就会拿到可自救的错误。
        浮窗里那条「（故意传错）回款日写成 2026-13-40」就是对照：它会先报 <code>INVALID_PARAMS</code>，
        而弹窗、搜索框和订单数据都不会被动过；删掉 SO-1001 之后再看上面这行读数，订单号选项和滚动上界会一起变小。
      </p>
    </div>
  </aside>
</template>

<style scoped>
.console {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 30;
  width: 340px;
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  border: 1px solid #dbe4f0;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
  font-size: 12px;
  color: #334155;
  overflow: hidden;
}
.console__bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}
.console__tag {
  color: #94a3b8;
  font-size: 11px;
}
.console__bar button {
  margin-left: auto;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
}
.console__body {
  padding: 10px;
  overflow: auto;
}
.console__row {
  margin: 0 0 6px;
  line-height: 1.6;
}
.console__row code {
  color: #0b7a3f;
  word-break: break-all;
}
.console__row code.missing {
  color: #94a3b8;
}
.console__row code.moving {
  color: #b45309;
}
.console__audit h4 {
  margin: 10px 0 4px;
  font-size: 12px;
}
.console__audit ol {
  margin: 0;
  padding-left: 18px;
  max-height: 160px;
  overflow: auto;
}
.console__audit .ok {
  margin: 0 6px;
  color: #15803d;
}
.console__audit .bad {
  margin: 0 6px;
  color: #b91c1c;
}
.console__audit .detail,
.console__audit .empty {
  color: #94a3b8;
}
.console__note,
.console__hint {
  color: #94a3b8;
  line-height: 1.7;
  margin: 8px 0 0;
}
</style>
