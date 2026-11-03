<script setup lang="ts">
/**
 * 案例 028：**表单校验与页面反馈感知（S9a）**。
 *
 * 业务页面（OrderIntake）只做了两件事：给可操作元素加 `v-tool`，
 * 把校验错误写成 `v-feedback` / 标准 ARIA。框架把它们转成快照里的 `feedback`。
 *
 * 右侧浮窗是问答入口：可以先点「先提交空表单，再根据反馈补全」看完整闭环。
 * 没配 `.env.local` 时用脚本模型；配了真模型就走真模型（同一份上下文）。
 */
import { AgentDock, usePling } from "@plingjs/vue";
import OrderIntake from "../src/components/OrderIntake.vue";
import { createScriptedLlm } from "./scripted-llm";

const pi = usePling();
const env = import.meta.env as Record<string, string | undefined>;
const injected = Boolean(pi.agent?.llm);
const useRealModel = !injected && Boolean(env.VITE_AGENT_BASE_URL && env.VITE_AGENT_MODEL);
const scripted = !injected && !useRealModel ? createScriptedLlm() : undefined;

const QUICK = useRealModel
  ? ["创建订单：客户华远科技，金额 3200，回款日设置为 30 天后", "先不填客户就提交，看到反馈后补全并重新提交"]
  : ["先提交空表单，再根据反馈补全", "创建订单：客户华远科技，金额 3200"];
</script>

<template>
  <main class="page">
    <OrderIntake class="page__app" />
    <p class="page__note">
      028：提交空表单后，页面会给出「客户 / 金额 / 回款日」三条结构化反馈。
      模型从 <code>feedback</code> 段读到 message 与 field，直接改对应输入，而不是反复盲点提交。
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
  max-width: 760px;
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
