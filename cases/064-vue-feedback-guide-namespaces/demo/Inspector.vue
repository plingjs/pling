<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import type { PlingPage } from "@plingjs/vue";

const props = defineProps<{ page: PlingPage }>();

const snapshot = ref(props.page.registry.snapshot());
const lastGuide = ref("还没有手动高亮");
let stop: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const refresh = (): void => {
  snapshot.value = props.page.registry.snapshot();
};

function flash(id: string): void {
  const found = props.page.registry.markGuideTarget(id, "waiting");
  lastGuide.value = found ? `${id} · waiting` : `${id} 不存在`;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    props.page.registry.markGuideTarget(id, "idle");
    lastGuide.value = `${id} · idle`;
  }, 900);
}

onMounted(() => {
  stop = props.page.registry.onChange(refresh);
  refresh();
});

onUnmounted(() => {
  stop?.();
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <section class="inspector" data-pling-ignore>
    <header class="inspector__head">
      <div>
        <p class="eyebrow">PAGE SNAPSHOT</p>
        <h2>同一条反馈，各归各岛</h2>
      </div>
      <span class="inspector__hint">点击空表单的保存按钮，生成两条反馈</span>
    </header>

    <div class="inspector__grid">
      <div>
        <h3>反馈</h3>
        <ul data-feedback-list>
          <li v-for="item in snapshot.feedback" :key="item.id">
            <code>{{ item.id }}</code>
            <span>{{ item.message }} · {{ item.scope }}</span>
          </li>
          <li v-if="snapshot.feedback.length === 0" class="empty">还没有反馈</li>
        </ul>
      </div>

      <div>
        <h3>动作</h3>
        <ul>
          <li v-for="action in snapshot.actions" :key="action.id">
            <code>{{ action.id }}</code>
            <span>{{ action.description }}</span>
          </li>
        </ul>
      </div>

      <div>
        <h3>指引目标</h3>
        <p class="guide-state">{{ lastGuide }}</p>
        <div class="guide-actions">
          <button type="button" @click="flash('left/focus')">高亮左岛输入框</button>
          <button type="button" @click="flash('right/focus')">高亮右岛输入框</button>
        </div>
      </div>
    </div>
  </section>
</template>
