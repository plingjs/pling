<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { sharePlingPageWithFrame, type PlingPage } from "@plingjs/vue";
import ReviewForm from "../src/ReviewForm.vue";
import Inspector from "./Inspector.vue";

const props = defineProps<{ page: PlingPage; frameSrc?: string }>();
const frame = ref<HTMLIFrameElement | null>(null);
let unshare: (() => void) | null = null;

onMounted(() => {
  if (frame.value) unshare = sharePlingPageWithFrame(frame.value, props.page);
});

onBeforeUnmount(() => {
  unshare?.();
  unshare = null;
});
</script>

<template>
  <main class="page-shell">
    <header class="hero">
      <p class="eyebrow">PLING · SAME-ORIGIN IFRAME PROJECTION</p>
      <h1>父页面与子页面，共用一套世界</h1>
      <p class="lede">
        左侧在主文档，右侧在 <code>&lt;iframe&gt;</code>。子页面通过
        <code>waitForPlingPageFromParent()</code> 取到父页面显式共享的运行时，
        动作 id 仍是本岛的 <code>frame/*</code>。
      </p>
    </header>

    <section class="grid">
      <section
        class="panel panel--parent"
        v-scope="{ id: 'light', label: '父页面审核区', description: '主文档中的审核区域' }"
      >
        <header class="panel__head">
          <div>
            <p class="panel__eyebrow">PARENT DOCUMENT</p>
            <h2>父页面区域</h2>
          </div>
          <span class="panel__badge">page/light</span>
        </header>
        <p class="panel__hint">iframe 之外的普通 Vue 岛。</p>
        <ReviewForm title="父页面审核" hint="动作与区域都在主文档。" tone="parent" />
      </section>

      <section class="panel panel--frame">
        <header class="panel__head">
          <div>
            <p class="panel__eyebrow">SAME-ORIGIN FRAME</p>
            <h2>子页面区域</h2>
          </div>
          <span class="panel__badge">frame/review</span>
        </header>
        <p class="panel__hint">子页面拥有自己的 document；registry 由父页面显式注入。</p>
        <iframe ref="frame" class="frame" :src="frameSrc ?? './frame.html'" title="Pling iframe 子页面"></iframe>
      </section>
    </section>

    <Inspector :page="page" />
  </main>
</template>
