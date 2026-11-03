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
        <p class="eyebrow">PLING · KEY NAMESPACE</p>
        <h1>同名身份，各归各岛</h1>
        <p class="lede">
          三个岛都使用局部 <code>inbox</code> 区域、<code>item-1</code> 记录与 <code>summary</code>
          状态。适配器的 <code>namespace</code> 自动把它们和动作一起落成完整身份；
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
          <h2>模型看到的完整身份</h2>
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
          <h3>记录</h3>
          <ul>
            <li v-for="record in snapshot.records" :key="record.id">
              <code>{{ record.id }}</code>
              <span>{{ record.label || Object.values(record.fields).join(' · ') }}</span>
            </li>
          </ul>
        </div>
        <div>
          <h3>状态</h3>
          <ul>
            <li v-for="view in snapshot.stateViews" :key="view.key">
              <code>{{ view.key }}</code>
              <span>{{ JSON.stringify(view.value) }}</span>
            </li>
          </ul>
        </div>
        <div>
          <h3>命名空间规则</h3>
          <ul>
            <li><code>inbox → vue/inbox</code><span>区域不会串</span></li>
            <li><code>item-1 → react/item-1</code><span>记录不会互相覆盖</span></li>
            <li><code>summary → vanilla/summary</code><span>状态 key 不再冲突</span></li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
