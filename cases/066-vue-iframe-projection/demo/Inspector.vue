<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { createExecutor, createPolicy } from "@plingjs/core";
import type { PlingPage } from "@plingjs/vue";

const props = defineProps<{ page: PlingPage }>();
const version = ref(0);
const lastRun = ref("等待执行");
const executor = createExecutor({
  registry: props.page.registry,
  policy: createPolicy(async () => true),
});
let offRegistry: (() => void) | undefined;

onMounted(() => {
  offRegistry = props.page.registry.onChange(() => {
    version.value += 1;
  });
  props.page.scopes.refresh();
});

onBeforeUnmount(() => {
  offRegistry?.();
  offRegistry = undefined;
});

const snapshot = computed(() => {
  version.value;
  return props.page.registry.snapshot();
});

async function run(id: string, args: Record<string, unknown> = {}): Promise<void> {
  const result = await executor.execute(id, JSON.stringify(args));
  if ("error" in result) {
    lastRun.value = `${id} · ${result.error.code}`;
  } else {
    const changed = result.result as { changed?: { observed?: boolean } };
    lastRun.value = `${id} · 成功${changed.changed?.observed === false ? "（页面没有可见变化）" : ""}`;
  }
  version.value += 1;
  props.page.scopes.refresh();
}

function refresh(): void {
  props.page.scopes.refresh();
  version.value += 1;
}
</script>

<template>
  <section class="inspector">
    <header class="inspector__head">
      <div>
        <p class="eyebrow">LIVE PROJECTION</p>
        <h2>父页面看到的完整动作清单</h2>
      </div>
      <button class="inspector__refresh" type="button" @click="refresh">刷新快照</button>
    </header>

    <div class="inspector__grid">
      <div>
        <h3>动作</h3>
        <ul class="inspector__list">
          <li v-for="action in snapshot.actions" :key="action.id">
            <strong>{{ action.id }}</strong>
            <span>{{ action.scope ?? "全局" }}</span>
          </li>
        </ul>
      </div>
      <div>
        <h3>页面身份</h3>
        <ul class="inspector__list">
          <li><strong>主文档</strong><span>{{ snapshot.page?.title ?? "unknown" }}</span></li>
          <li><strong>区域</strong><span>{{ snapshot.scopes.map((scope) => scope.id).join(" · ") }}</span></li>
        </ul>
      </div>
      <div>
        <h3>模拟 agent 调用</h3>
        <div class="inspector__actions">
          <button type="button" @click="run('frame/draft', { text: '由父页面执行器写入 iframe' })">填子页面输入</button>
          <button type="button" @click="run('frame/submit')">提交子页面</button>
          <button type="button" @click="run('page/submit')">提交父页面</button>
        </div>
        <p class="inspector__result">{{ lastRun }}</p>
      </div>
    </div>
  </section>
</template>
