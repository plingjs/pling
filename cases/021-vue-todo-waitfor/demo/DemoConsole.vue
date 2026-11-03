<script setup lang="ts">
/**
 * **演示控制台**（demo 专用：既不是框架代码，也不是业务代码）。
 *
 * 这里放的都是「讲课用的读数」：模型此刻看到的行数据、哪些动作存在但不可用、
 * 业务侧自己的审计日志、确认闸门的开关。真正的产品界面里这些都不该有 ——
 * 业务只需要一个 `<AgentDock />`，用户只需要那个浮窗。
 *
 * 同一个道理：这份文件可以直接删掉，业务页面一行都不用改。
 */
import { computed, onUnmounted, ref } from "vue";
import { usePling } from "@plingjs/vue";
import { latencyMs, setLatency } from "../src/api/backend";
import { activity } from "../src/data/activity";

/** 确认闸门开关由外层持有（浮窗要读它）—— 控制台只负责把它摆出来 */
const props = defineProps<{ gateEnabled: boolean }>();
const emit = defineEmits<{ "update:gateEnabled": [enabled: boolean] }>();

const pi = usePling();
const open = ref(true);

/** 快照不是响应式对象：靠注册表的变更信号把它接进依赖追踪 */
const tick = ref(0);
const off = pi.registry.onChange(() => {
  tick.value += 1;
});
onUnmounted(off);

/** 模型看到的行数据（017 起的 `v-record`）—— 顺序即页面顺序，拖完立刻是新的 */
const records = computed(() => {
  void tick.value;
  return pi.registry.snapshot().records;
});
const recordsTotal = computed(() => {
  void tick.value;
  return pi.registry.snapshot().recordsTotal;
});
const recordsText = computed(() => {
  const shown = records.value
    .slice(0, 4)
    .map((record) => {
      const fields = Object.entries(record.fields)
        .map(([key, value]) => `${key} ${typeof value === "string" ? value : JSON.stringify(value)}`)
        .join(" / ");
      return `${record.id}（${fields}）`;
    });
  if (!shown.length) return "";
  return shown.join("；") + (records.value.length > 4 ? "；…" : "");
});

/** 同一份快照里的「存在但此刻不可用」——模型看到的就是它 */
const unavailableText = computed(() => {
  void tick.value;
  const snapshot = pi.registry.snapshot();
  if (!snapshot.unavailable.length) return "（没有）";
  return `${snapshot.unavailableTotal} 个：${snapshot.unavailable
    .map((item) => `${item.id}：${item.reason ?? "此刻不可用"}`)
    .join("；")}`;
});

const recentAudit = computed(() => activity.slice(0, 8));

const latency = ref(latencyMs());

/**
 * 「后端延迟」开关：把 `src/api/backend.ts` 里的假接口调快 / 调慢。
 *
 * 这是这一版最值得亲手拨一下的旋钮 —— 拨到 0 时一切同步，期望看起来「没用」；
 * 拨回 400ms，就能看见 agent **停下来等**，以及回执里那句 `expect`。
 */
function onLatency(event: Event): void {
  const ms = Number((event.target as HTMLSelectElement).value);
  setLatency(ms);
  latency.value = ms;
}
</script>

<template>
  <!--
    `data-pling-ignore`：这一版开了 L1 自动派生，而「演示控制台」是**讲课脚手架**、不是业务 ——
    它那个「展开 / 收起」按钮不该变成 agent 的动作（否则它会去操作讲课用的读数面板）。
    这就是「排除开关」的用法：写在某个祖先上，整棵子树都不派生。
  -->
  <aside
    class="console"
    :class="{ 'is-closed': !open }"
    aria-label="演示控制台"
    data-pling-ignore
  >
    <header class="console__bar">
      <strong>演示控制台</strong>
      <span class="console__tag"></span>
      <label class="console__gate" title="打开后：写动作会停下来等你点按钮，danger 永远只批本次">
        <input type="checkbox" :checked="props.gateEnabled" @change="toggleGate" />
        确认闸门
      </label>
      <label class="console__gate" title="模拟接口耗时：拨到 0 一切同步（期望看起来「没用」），拨回去就能看见 agent 停下来等">
        后端延迟
        <select :value="latency" @change="onLatency">
          <option :value="0">0ms</option>
          <option :value="400">400ms</option>
          <option :value="1500">1500ms</option>
        </select>
      </label>
      <button type="button" @click="open = !open">{{ open ? "收起" : "展开" }}</button>
    </header>

    <div v-if="open" class="console__body">
      <p class="console__row">
        <span>模型看到的行数据（此处 {{ records.length }} 条 / 共 {{ recordsTotal }} 条）：</span>
        <code v-if="recordsText">{{ recordsText }}</code>
        <code v-else class="missing">（还没有）在每一行的根元素上加 v-record，模型就能读到字段</code>
      </p>

      <p class="console__row">
        <span>此刻「存在但不可用」的动作：</span><code>{{ unavailableText }}</code>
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
          S3 起两边都会带上「变更：…」（本次执行前后差了什么）——
          「执行了」和「生效了」是两件事，只留前者的话，出事时查不出所以然。
        </p>
      </section>

      <p class="console__hint">
        「试一句」的按钮在右下角浮窗里（框架的 <code>quick</code>）。本案例的几条任务**都不是写死 id 的**：
        「把优先级最高的一件事标记完成」先在行数据里找出「未完成 + 高优先级」的那一条，
        「清掉所有已完成的待办」按记录逐条删，输入里带上「名字」也能按名字定位到某一条 ——
        真模型读的是框架拼进 <code>&lt;page_data&gt;</code> 的同一份数据。
        想看「无变化」长什么样：先别动筛选，直接点「切回「全部」筛选」。
      </p>

      <p class="console__hint">
        <strong>这一版最值得看的</strong>：让 agent「添加一条：买牛奶」——
        写操作要过 400ms 的假接口，所以它会<strong>停一下再回话</strong>。
        浮窗「最近操作」里这一步的回执带着 <code>expect: 新待办出现在列表里</code>，
        变更证据是 <code>新增 1 行（t7）</code>，而不是那句「没有观察到变化」。
        把「后端延迟」拨到 0 再看一次：现象消失，回执也变回「无变化」——
        这就是 S4 修的那个时序坑。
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
  width: 360px;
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
