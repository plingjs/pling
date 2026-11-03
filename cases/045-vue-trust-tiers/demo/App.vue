<script setup lang="ts">
import { computed, ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";
import TrustLegend from "./TrustLegend.vue";
import { createScriptedLlm, tasks } from "./scripted-llm";

/**
 * 045：同一份业务页面，演示三种本地审批档位。
 *
 * 关键点不是「又多了一个后端」，而是：大多数项目到这里就够了。
 * 需要后端签发挑战、回执核验时，再把 044 当作可选的高保证档接入。
 */
const scriptedLlm = createScriptedLlm();
const pi = usePling();
const realModelReady = Boolean(import.meta.env.VITE_AGENT_BASE_URL && import.meta.env.VITE_AGENT_API_KEY);
// 宿主（含 real-model 测试）可以用 createPling({ agent: { config: { baseUrl, model } } })
// 显式指定真模型；只注入 llm 时仍按注入的模型跑。
const injectedRealConfig = Boolean(
  !pi.agent?.llm && (pi.agent?.config?.baseUrl || pi.agent?.config?.model),
);
const useRealModel = ref(injectedRealConfig);

// 测试或宿主应用可以通过 createPling({ agent: { llm } }) 注入模型；
// demo 自己默认用脚本模型，所以克隆这个案例后不需要先配密钥。
const llm = computed(() => (useRealModel.value ? undefined : (pi.agent?.llm ?? scriptedLlm)));
const config = computed(() => ({
  defaultApproval: "kind" as const,
  model: useRealModel.value ? undefined : "脚本演示（不联网）",
  minActionIntervalMs: 260,
}));
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />
    <TrustLegend />

    <p class="page__note">
      045：业务仍是纯 Vue + 本地 state。低风险动作写 <code>confirm: false</code>；普通写操作交给
      <code>defaultApproval: "kind"</code> 问一次；删除 / 批量清除 / 重置保持 <code>danger</code>，每次必问。
      页面没有任何审批后端。
    </p>

    <label v-if="realModelReady" class="page__model">
      <input v-model="useRealModel" type="checkbox" />
      使用 .env.local 里的真模型
    </label>

    <AgentDock
      :key="useRealModel ? 'real' : 'script'"
      title="Todo 助手"
      :quick="tasks.map((task) => task.label)"
      :llm="llm"
      :config="config"
    />
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f7fb;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #0f172a;
}
.page {
  max-width: 760px;
  margin: 0 auto;
  padding: 40px 20px 96px;
}
.page__note {
  margin: 16px 0 0;
  color: #8094a6;
  font-size: 12px;
  line-height: 1.7;
  text-align: center;
}
.page__note code {
  color: #5d7890;
}
.page__model {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  margin-top: 10px;
  color: #647d91;
  font-size: 12px;
}
</style>
