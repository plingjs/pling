<script setup lang="ts">
/**
 * 演示控制台（demo 专用，不是框架也不是业务）。
 * 只显示「模型此刻看到的东西」里和 S6b-2 有关的部分。
 */
import { computed, onUnmounted, ref } from "vue";
import { usePling } from "@plingjs/vue";
import { activity } from "../src/data/activity";

const props = defineProps<{ gateEnabled: boolean }>();
const emit = defineEmits<{ "update:gateEnabled": [enabled: boolean] }>();

const pi = usePling();
const open = ref(true);
const tick = ref(0);
const off = pi.registry.onChange(() => {
  tick.value += 1;
});
onUnmounted(off);

const actions = computed(() => {
  void tick.value;
  return pi.registry.snapshot().actions;
});
const flows = computed(() => actions.value.filter((action) => action.flowSteps));
const resume = computed(() => actions.value.find((action) => action.id === "pling_resume_flow"));
const hovers = computed(() => actions.value.filter((action) => action.primitive === "hover"));
const selected = computed(() => actions.value.find((action) => action.id === "select_ticket"));
const recentAudit = computed(() => activity.slice(0, 6));

function toggleGate(event: Event): void {
  emit("update:gateEnabled", (event.target as HTMLInputElement).checked);
}
</script>

<template>
  <aside class="console" :class="{ 'is-closed': !open }" aria-label="演示控制台">
    <header class="console__bar">
      <strong>演示控制台</strong>
      <label class="console__gate">
        <input type="checkbox" :checked="props.gateEnabled" @change="toggleGate" />
        确认闸门
      </label>
      <button type="button" @click="open = !open">{{ open ? "收起" : "展开" }}</button>
    </header>

    <div v-if="open" class="console__body">
      <p class="row">
        <span>动作总数：</span><code>{{ actions.length }}</code>
      </p>
      <p class="row">
        <span>hover 原语：</span>
        <code v-if="hovers.length">{{ hovers.map((action) => `${action.id}（${action.kind}）`).join("；") }}</code>
        <code v-else class="missing">（没有）</code>
      </p>
      <p class="row">
        <span>流程（1 个 tool / N 步）：</span>
        <code v-if="flows.length">{{ flows.map((action) => `${action.id} (flow:${action.flowSteps} steps / ${action.kind})`).join("；") }}</code>
        <code v-else class="missing">（没有）</code>
      </p>
      <p class="row">
        <span>选工单的动作：</span>
        <code v-if="selected">{{ selected.id }}（{{ selected.params.properties?.ticket ? "带动态选项" : "参数" }}）</code>
        <code v-else class="missing">（没有）</code>
      </p>
      <p class="row">
        <span>续跑句柄：</span>
        <code v-if="resume">pling_resume_flow（有流程失败时才会出现）</code>
        <code v-else class="missing">（当前没有失败的流程）</code>
      </p>

      <section class="audit">
        <h4>业务侧审计（{{ activity.length }} 条）</h4>
        <ol>
          <li v-for="entry in recentAudit" :key="entry.seq">
            <code>{{ entry.id }}</code>
            <span :class="entry.ok ? 'ok' : 'bad'">{{ entry.ok ? "成功" : "失败" }}</span>
            <span>{{ entry.detail }}</span>
          </li>
          <li v-if="!recentAudit.length" class="missing">还没有动作。</li>
        </ol>
      </section>

      <p class="hint">
        点浮窗里的任务，看每条流程只产生 **1 行**「最近操作」，点开是 N 步明细。
        「归档」和「打印」会先 hover 打开菜单 —— 菜单项在 hover 之前**不在动作清单里**（逐步解析）。
        日期选择器是 5 步；上传是 3 步且走业务注入；图表是 1 条带参数的动作，不是 6 个点动作。
      </p>
    </div>
  </aside>
</template>

<style scoped>
.console { position: fixed; top: 16px; right: 16px; z-index: 30; width: 330px; max-height: calc(100vh - 32px); overflow: auto; border: 1px solid #dbe4f0; border-radius: 10px; background: #fff; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12); font-size: 12px; color: #334155; }
.console.is-closed { width: auto; }
.console__bar { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
.console__bar strong { flex: 1; }
.console__body { padding: 10px; }
.row { margin: 6px 0; line-height: 1.5; }
.row span { color: #64748b; }
.row code { display: inline-block; padding: 1px 4px; border-radius: 4px; background: #f1f5f9; word-break: break-all; }
.missing { color: #94a3b8; }
.audit { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
.audit h4 { margin: 0 0 6px; font-size: 12px; }
.audit ol { margin: 0; padding-left: 16px; }
.audit li { margin: 3px 0; }
.ok { color: #15803d; margin-left: 4px; }
.bad { color: #b91c1c; margin-left: 4px; }
.hint { margin: 10px 0 0; padding-top: 8px; border-top: 1px solid #e2e8f0; color: #94a3b8; line-height: 1.6; }
</style>
