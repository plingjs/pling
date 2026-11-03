<script setup lang="ts">
/**
 * 案例 032：Vue 页面交互声明覆盖率。
 *
 * 业务页面只做原来的业务：列表页打开详情、详情页改状态、返回列表。
 * 入口没有 `createPling({ page: { router } })`：router 只通过 app.use(router) 注册，
 * 框架在挂载时自动探测 `$router`，把 `route.name / path / params / meta.title` 放进快照的 `page` 段。
 * 模型因此知道「我现在在订单详情页，参数是 SO-1002」，而不是只有一张扁平的动作清单。
 */
import { computed, ref } from "vue";
import { RouterView, useRoute } from "vue-router";
import { AgentDock, AgentPanel, usePling } from "@plingjs/vue";
import { createScriptedLlm } from "./scripted-llm";

const pi = usePling();
const route = useRoute();
const notice = ref("点开开发者诊断，查看未声明控件。");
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
      —— 页面身份仍由 Vue Router 自动探测；本例增加只读交互覆盖率诊断。
    </p>
    <section class="coverage-sample" aria-labelledby="coverage-sample-title">
      <h2 id="coverage-sample-title">存量页面迁移检查样例</h2>
      <p>{{ notice }}</p>
      <div class="coverage-sample__controls">
        <button
          type="button"
          v-tool="{ id: 'coverage_declared_demo', desc: '显示已声明控件示例提示', kind: 'read' }"
          @click="notice = '这个按钮已通过 v-tool 声明。'"
        >已声明按钮</button>
        <button id="coverage_missing" type="button" @click="notice = '这个按钮尚未声明为 Agent 工具。'">未声明按钮</button>
        <input id="coverage_input" aria-label="未声明的搜索输入框" placeholder="未声明的搜索框" />
      </div>
    </section>
    <details class="devtools" data-pling-ui>
      <summary>开发者诊断：交互元素声明覆盖率</summary>
      <AgentPanel title="Pling 页面诊断" />
    </details>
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
.coverage-sample,
.devtools {
  margin-top: 16px;
  padding: 16px;
  border: 1px solid #dbeafe;
  border-radius: 12px;
  background: #fff;
}
.coverage-sample h2 {
  margin: 0 0 6px;
  font-size: 15px;
}
.coverage-sample p {
  color: #64748b;
  font-size: 13px;
}
.coverage-sample__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.coverage-sample__controls button,
.coverage-sample__controls input {
  padding: 7px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 7px;
  background: #f8fbff;
}
.devtools summary {
  color: #0369a1;
  cursor: pointer;
}
</style>
