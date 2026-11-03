<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import type { Snapshot } from "@plingjs/core";
import VueTodoIsland from "../src/VueTodoIsland.vue";
import { page } from "./plings";

const snapshot = ref<Snapshot>(page.registry.snapshot());
let timer: ReturnType<typeof setInterval> | null = null;

const refresh = (): void => {
  snapshot.value = page.registry.snapshot();
};

onMounted(() => {
  refresh();
  timer = setInterval(refresh, 400);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <div class="page">
    <header class="hero">
      <div>
        <p class="eyebrow">PLING · MIXED FRAMEWORK PAGE</p>
        <h1>一个页面，三种框架</h1>
        <p class="lede">
          Vue、React 与原生 DOM 各自保留自己的状态和事件系统；它们通过
          <code>createPlingPage()</code> 共享同一个 registry 与可见性判定。
          右下角的问答入口只有一份，但能看到并操作三个岛。
        </p>
      </div>
      <div class="hero__stat">
        <strong>{{ snapshot.total }}</strong>
        <span>个可执行动作</span>
      </div>
    </header>

    <section class="islands">
      <VueTodoIsland />
      <div id="react-root" class="island-slot"></div>
      <div id="vanilla-root" class="island-slot"></div>
    </section>

    <section class="inspector" data-pling-ignore>
      <header class="inspector__head">
        <div>
          <p class="eyebrow">PAGE SNAPSHOT</p>
          <h2>模型看到的同一份世界</h2>
        </div>
        <span class="inspector__hint">每 400ms 刷新，只读</span>
      </header>
      <div class="inspector__grid">
        <div>
          <h3>区域</h3>
          <ul>
            <li v-for="scope in snapshot.scopes" :key="scope.id">
              <code>{{ scope.id }}</code>
              <span>{{ scope.label || scope.id }}</span>
            </li>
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
          <h3>记录</h3>
          <ul>
            <li v-for="record in snapshot.records" :key="record.id">
              <code>{{ record.id }}</code>
              <span>{{ record.label || record.id }}</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
