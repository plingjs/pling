<script setup lang="ts">
/**
 * 案例 030：Vue Router 零配置页面身份。
 *
 * 业务页面只做原来的业务：列表页打开详情、详情页改状态、返回列表。
 * 入口没有 `createPling({ page: { router } })`：router 只通过 app.use(router) 注册，
 * 框架在挂载时自动探测 `$router`，把 `route.name / path / params / meta.title` 放进快照的 `page` 段。
 * 模型因此知道「我现在在订单详情页，参数是 SO-1002」，而不是只有一张扁平的动作清单。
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
      —— 入口只有 <code>createPling()</code>，router 靠 <code>app.use(router)</code> 自动探测。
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
