<script setup lang="ts">
/**
 * 案例 033：页面 agent 评测集。
 *
 * 业务页面沿用 030：列表页打开详情、详情页改状态、返回列表。
 * 评测用例在 `src/eval/suite.ts`，对同一条输入同时检查动作过程与最终业务状态。
 */
import { computed } from "vue";
import { RouterView, useRoute } from "vue-router";
import { AgentDock, usePling } from "@plingjs/vue";
import { createScriptedLlm } from "./scripted-llm";

const pi = usePling();
const route = useRoute();
const env = import.meta.env as Record<string, string | undefined>;
const injected = Boolean(pi.agent?.llm);
const useRealModel = !injected && Boolean(env.VITE_AGENT_BASE_URL && env.VITE_AGENT_MODEL);
const scripted = !injected && !useRealModel ? createScriptedLlm() : undefined;

const QUICK = useRealModel
  ? ["打开 SO-1002 的详情，把状态改为已发货，再返回列表", "查看 SO-1003 的详情"]
  : ["打开 SO-1002，标记已发货，再返回列表", "打开 SO-1003 的详情"];

const currentPage = computed(() => `${String(route.name ?? "unknown")} · ${route.path}`);
</script>

<template>
  <main class="page">
    <RouterView />
    <p class="page__note">
      当前页面身份：<code>{{ currentPage }}</code>
      —— 同一份页面既能聊天操作，也能跑 <code>pnpm test:eval</code> 的评测集。
    </p>
    <AgentDock title="订单助手" :quick="QUICK" v-bind="scripted ? { llm: scripted } : {}" />
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #0f172a;
}
.page {
  max-width: 780px;
  margin: 0 auto;
  padding: 40px 20px 110px;
}
.page__note {
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
  text-align: center;
}
.page__note code {
  color: #64748b;
}
</style>
