<script setup lang="ts">
/**
 * 案例 036：敏感数据（S14）—— 让模型**知道这里有手机号**，但看不到号码。
 *
 * 业务页面（015 的订单后台 + 弹窗）这一版只多了**一行**：`<tr src/components/OrderAdmin.vue>` 上的
 * `v-record="order"`。有它之后，模型看到的就不再只是「能删 SO-1001」，
 * 还有「SO-1001 的客户是……、金额 3200、状态待审批」—— 于是它能**基于数据判断**
 * （「找出金额最高的那一笔」），而不是照着清单点名。
 *
 * 这个文件是业务侧接线的**全部内容**，而且它现在只是一个标签：
 *
 *     <AgentDock :quick="任务" :llm="脚本模型" :gate="…" :config="…" @event="审计" />
 *
 * 会话、事件流、确认面板、上下文水位、「最近操作」页签都在浮窗里（框架自己管）。
 * 右上角的「演示控制台」是**讲课用的读数**，不是产品界面（见 DemoConsole.vue 的说明）。
 * 脚本模型（replay）驱动，不联网、不花钱。层叠的取舍见 docs/TUTORIAL.md 与 docs/PERCEPTION-01.md。
 */
import { computed, ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import type { SessionEvent } from "@plingjs/agent";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { recordActivity } from "../src/data/activity";
import DemoConsole from "./DemoConsole.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";

const pi = usePling();

/** 确认闸门：默认关掉，方便先把闭环跑顺；打开后写动作会停下等你点按钮（danger 永远只批本次）。 */
const gateEnabled = ref(false);

/**
 * 模型配置。这个演示**不联网**：模型是注入的脚本模型，所以 `baseUrl` 不用给
 * （框架知道「注入了 llm 就没有连哪儿这回事」）。`minActionIntervalMs` 是两步之间的最小间隔 ——
 * 脚本模型跑得比人快太多，同一批里的动作只隔一帧，弹窗会「唰」地开完又关，人看不清发生了什么。
 */
const scriptedLlm = createScriptedLlm({
  // 脚本模型的「眼睛」：状态 + 行数据（真模型看的是框架拼进 <page_data> 的同一份）
  read: () => (pi.registry.snapshot().state.list ?? {}) as Record<string, unknown>,
  readRecords: () => pi.registry.snapshot().records,
  stepDelayMs: pacing.stepDelayMs,
});

/**
 * 真模型开关：`.env.local` 里同时有地址和 key 才出现。
 *
 * 默认仍是脚本模型 —— 页面演示不联网、不花钱、每次一样。想看真模型怎么处理
 * `{{p:…}}` 代号，在右上角控制台勾上「真模型」即可（会重建 agent，开一段新会话）。
 */
const realModelReady = Boolean(
  import.meta.env.VITE_AGENT_BASE_URL && import.meta.env.VITE_AGENT_API_KEY,
);
const useRealModel = ref(false);

const config = computed(() =>
  useRealModel.value
    ? { minActionIntervalMs: pacing.minActionIntervalMs }
    : { model: "脚本演示（不联网）", minActionIntervalMs: pacing.minActionIntervalMs },
);
const llm = computed(() => (useRealModel.value ? undefined : scriptedLlm));

/**
 * 业务侧审计：agent 做过的每一步都落到业务自己的日志里（框架不关心业务怎么记）。
 * 浮窗里的「最近操作」是**框架视角**（会话事件流）；这里是**业务视角**（要上报 / 落库就接这里）。
 */
function onEvent(event: SessionEvent): void {
  if (event.type !== "tool_result") return;
  recordActivity(event.id, !("error" in event.result), detailOf(event.result));
}

function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  return ((result as { result?: { warning?: string } }).result?.warning) ?? "ok";
}
</script>

<template>
  <main class="page">
    <OrderAdmin />

    <!-- 讲课用的读数：模型此刻看到什么、哪些动作存在但不可用、业务自己的审计。删掉不影响业务。 -->
    <DemoConsole
      v-model:gate-enabled="gateEnabled"
      v-model:real-model="useRealModel"
      :real-model-ready="realModelReady"
    />

    <!--
      问答入口：一个标签接完。浮窗里两个页签 —— 对话（默认）与最近操作。
      业务不需要认识会话、事件流、确认队列，也不需要自己写循环。
    -->
    <AgentDock
      :key="useRealModel ? 'real' : 'script'"
      title="让 agent 操作这个页面"
      :quick="tasks.map((task) => task.label)"
      :llm="llm"
      :config="config"
      :gate="() => gateEnabled"
      @event="onEvent"
    />

    <p class="page__note">
      036：行数据改成显式挑字段，敏感值在声明处就换掉 ——
      <code>sensitive(order.phone, 'token')</code> 让模型只看到 <code v-pre>{{p:…}}</code> 代号，
      <code>sensitive(order.idCard, 'token')</code> 同理。
      右上角控制台那行「模型看到的行数据」就是模型真正收到的东西；页面上的真值它一次都没见过，
      而你（用户）在聊天里看到的是还原后的真值。
    </p>

  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.page {
  padding: 24px 380px 96px 24px;
}
.page__note {
  margin-top: 24px;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
}
.page__note code {
  color: #64748b;
}
</style>
