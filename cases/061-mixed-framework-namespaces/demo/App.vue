<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import type { Snapshot } from "@plingjs/core";
import VueDraftIsland from "../src/VueDraftIsland.vue";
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
        <p class="eyebrow">PLING · ACTION NAMESPACE</p>
        <h1>同名动作，各归各岛</h1>
        <p class="lede">
          三个岛都在自己的业务代码里使用 <code>draft</code> 和 <code>submit</code>。
          适配器的 <code>namespace</code> 自动把它们落成带前缀的完整 id；
          页面仍然只有一份 registry、一个问答入口。
        </p>
      </div>
      <div class="hero__stat">
        <strong>{{ snapshot.total }}</strong>
        <span>个命名空间动作</span>
      </div>
    </header>

    <section class="islands">
      <VueDraftIsland />
      <div id="react-root" class="island-slot"></div>
      <div id="vanilla-root" class="island-slot"></div>
    </section>

    <section class="inspector" data-pling-ignore>
      <header class="inspector__head">
        <div>
          <p class="eyebrow">PAGE SNAPSHOT</p>
          <h2>模型看到的完整动作 id</h2>
        </div>
        <span class="inspector__hint">同一个局部 id，三个命名空间</span>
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
          <h3>命名空间规则</h3>
          <ul>
            <li><code>draft → vue/draft</code><span>岛内代码只写局部 id</span></li>
            <li><code>submit → react/submit</code><span>整页不会重名</span></li>
            <li><code>steps 自动固化</code><span>复合动作不会跑错岛</span></li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
