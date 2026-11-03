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
import { computed, onUnmounted, ref } from "vue";
import { usePling } from "@plingjs/vue";
import { activity } from "../src/data/activity";
import { hookLog, hookPolicy } from "./hooks";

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
const recentHooks = computed(() => hookLog.slice(0, 8));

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
        <span>此刻「存在但不可用」的动作（{{ unavailableCount }} 个）：</span>
        <code>{{ unavailableText }}</code>
      </p>

      <section class="console__hooks">
        <h4>应用级钩子（{{ hookLog.length }} 条记录）</h4>
        <label>
          <input v-model="hookPolicy.blockDeletes" type="checkbox" />
          PreToolUse：删除前风控拦截
        </label>
        <label>
          <input v-model="hookPolicy.annotateExports" type="checkbox" />
          PostToolUse：导出回执补充 audited
        </label>
        <ol>
          <li v-for="entry in recentHooks" :key="entry.seq">
            <code>{{ entry.stage }}</code>
            <code>{{ entry.id }}</code>
            <span class="detail">{{ entry.detail }}</span>
          </li>
          <li v-if="!recentHooks.length" class="empty">还没有钩子执行。</li>
        </ol>
        <p class="console__note">
          钩子只在 <code>main.ts</code> 的 <code>createPling({ agent: { hooks } })</code> 接线一次。
          关掉「删除风控」再试一次，就能看到同一个删除动作真正执行。
        </p>
      </section>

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
        行内动作只暴露给此刻可见的行，所以「审批 / 删除某一行」会先搜索把它带进可见区。
        输入里带上订单号（如「删除 SO-1030」）会替换脚本里的目标 —— 脚本模型读不懂语义，只能做参数替换。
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
.console__audit h4 {
  margin: 10px 0 4px;
  font-size: 12px;
}
.console__hooks h4 {
  margin: 10px 0 4px;
  font-size: 12px;
}
.console__hooks label {
  display: block;
  margin: 2px 0;
  color: #475569;
}
.console__hooks ol {
  margin: 6px 0 0;
  padding-left: 18px;
  max-height: 130px;
  overflow: auto;
}
.console__hooks .detail,
.console__hooks .empty {
  margin-left: 6px;
  color: #94a3b8;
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
