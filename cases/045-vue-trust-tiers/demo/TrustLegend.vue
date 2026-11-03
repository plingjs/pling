<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { usePling } from "@plingjs/vue";

const pi = usePling();
const version = ref(0);
let off: (() => void) | null = null;

onMounted(() => {
  off = pi.registry.onChange(() => {
    version.value += 1;
  });
});
onUnmounted(() => off?.());

const levels = [
  { key: "none", title: "直接执行", why: "低风险、可逆；明确写 confirm: false，不受默认档位影响。" },
  { key: "ask", title: "首次确认", why: "write 的默认档；本会话内可对同形状动作选择「始终允许」。" },
  { key: "ask-always", title: "每次确认", why: "danger 或 confirm: 'always'；不提供长期授权。" },
] as const;

const groups = computed(() => {
  void version.value;
  const actions = pi.registry.snapshot().actions;
  return levels.map((level) => {
    const matched = actions.filter((action) => action.approval === level.key);
    return {
      ...level,
      count: matched.length,
      examples: [...new Set(matched.map((action) => action.id))].slice(0, 4),
    };
  });
});
</script>

<template>
  <section class="trust" aria-label="当前页面的审批信任分层">
    <header class="trust__head">
      <div>
        <h2>审批信任分层</h2>
        <p>本页没有审批后端。下面三档全部由同一份 <code>v-tool</code> 声明解析而来。</p>
      </div>
      <code>approval</code>
    </header>

    <div class="trust__grid">
      <article v-for="level in groups" :key="level.key" class="trust__card" :data-level="level.key">
        <div class="trust__title">
          <strong>{{ level.title }}</strong>
          <span>{{ level.count }} 个</span>
        </div>
        <code>{{ level.key }}</code>
        <p>{{ level.why }}</p>
        <div class="trust__examples">
          <span v-for="id in level.examples" :key="id">{{ id }}</span>
          <span v-if="level.count > level.examples.length">…</span>
        </div>
      </article>
    </div>

    <p class="trust__note">
      「每次确认」是前端能给出的最强本地保证；需要后端核验、不可否认或跨 Agent 审计时，
      才升级到后端签发 challenge / receipt 的参考实现。
    </p>
  </section>
</template>

<style scoped>
.trust {
  margin-top: 18px;
  padding: 18px 20px;
  border: 1px solid #dbe7f3;
  border-radius: 12px;
  background: #f8fbfe;
}
.trust__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.trust__head h2 {
  margin: 0;
  font-size: 15px;
  color: #0f3b5f;
}
.trust__head p,
.trust__note {
  margin: 5px 0 0;
  color: #5b7185;
  font-size: 12px;
  line-height: 1.7;
}
.trust__head > code {
  padding: 3px 8px;
  border-radius: 999px;
  background: #e6f4fb;
  color: #1570a6;
  font-size: 11px;
}
.trust__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}
.trust__card {
  min-width: 0;
  padding: 12px;
  border: 1px solid #dce8f2;
  border-radius: 10px;
  background: #fff;
}
.trust__card[data-level="none"] {
  border-top: 3px solid #54b98a;
}
.trust__card[data-level="ask"] {
  border-top: 3px solid #2e9df7;
}
.trust__card[data-level="ask-always"] {
  border-top: 3px solid #e79a3b;
}
.trust__title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.trust__title strong {
  color: #173a56;
  font-size: 13px;
}
.trust__title span {
  color: #7b91a5;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.trust__card > code {
  display: inline-block;
  margin-top: 4px;
  color: #2e9df7;
  font-size: 11px;
}
.trust__card > p {
  min-height: 54px;
  margin: 8px 0;
  color: #647d91;
  font-size: 11px;
  line-height: 1.6;
}
.trust__examples {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.trust__examples span {
  max-width: 100%;
  padding: 2px 6px;
  overflow: hidden;
  border-radius: 4px;
  background: #f0f6fa;
  color: #46657d;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.trust__note {
  padding-top: 10px;
  border-top: 1px solid #e6eef5;
}
@media (max-width: 720px) {
  .trust__grid {
    grid-template-columns: 1fr;
  }
}
</style>
