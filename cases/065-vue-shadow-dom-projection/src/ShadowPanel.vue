<script setup lang="ts">
import { createApp, onBeforeUnmount, onMounted, ref, toRaw, type App as VueApp } from "vue";
import type { PlingElement } from "@plingjs/vue";
import ReviewForm from "./ReviewForm.vue";

const props = defineProps<{ pling: PlingElement }>();
const host = ref<HTMLElement | null>(null);
let shadowApp: VueApp | null = null;

const shadowStyle = `
  :host { display: block; }
  * { box-sizing: border-box; }
  .review { display: grid; gap: 14px; padding: 22px; border: 1px solid #b8e2ff; border-radius: 22px; background: #fff; color: #10233a; }
  .review__head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
  .review__eyebrow { margin: 0 0 6px; color: #0b76bd; font-size: 10px; font-weight: 800; letter-spacing: .14em; }
  .review h2 { margin: 0; font-size: 20px; letter-spacing: -.03em; }
  .review__badge { border-radius: 999px; padding: 5px 9px; background: #dff2ff; color: #0b6ea8; font-size: 11px; font-weight: 700; }
  .review__hint { margin: 0; color: #6b8296; font-size: 12px; line-height: 1.6; }
  .review__form { display: grid; gap: 10px; padding: 12px; border-radius: 16px; background: #f7fbff; }
  .review__field { display: grid; gap: 6px; color: #45647c; font-size: 12px; font-weight: 700; }
  .review__field input { width: 100%; border: 1px solid #cfe6f7; border-radius: 10px; padding: 10px 11px; color: #10233a; background: #fff; font: inherit; outline: none; }
  .review__field input:focus { border-color: #2e9df7; box-shadow: 0 0 0 3px rgba(46,157,247,.14); }
  .review__error { margin: 0; border-radius: 9px; padding: 8px 10px; color: #b7354e; background: #ffecef; font-size: 12px; }
  .review__actions { display: flex; gap: 8px; }
  .review__actions button { border: 0; border-radius: 9px; padding: 9px 12px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
  .review__submit { color: #fff; background: #1686d9; }
  .review__clear { color: #0b6ea8; background: #e4f4ff; }
  .review__list { margin: 0; padding-left: 18px; color: #45647c; font-size: 13px; line-height: 1.7; }
`;

onMounted(() => {
  if (!host.value) return;
  const root = host.value.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = shadowStyle;
  const mountPoint = document.createElement("div");
  root.append(style, mountPoint);

  shadowApp = createApp(ReviewForm, {
    title: "Shadow 审核",
    hint: "动作声明在 shadow root 里，区域却来自宿主上的 v-scope。",
    tone: "shadow",
  });
  shadowApp.use(toRaw(props.pling).plugin);
  shadowApp.mount(mountPoint);
});

onBeforeUnmount(() => {
  shadowApp?.unmount();
  shadowApp = null;
});
</script>

<template>
  <section
    class="panel panel--shadow"
    v-scope="{ id: 'review', label: 'Shadow 审核区', description: '承载 shadow root 的宿主区域' }"
  >
    <header class="panel__head">
      <div>
        <p class="panel__eyebrow">HOST · LIGHT DOM</p>
        <h2>宿主区域</h2>
      </div>
      <span class="panel__badge">跨边界继承</span>
    </header>
    <p class="panel__hint">下面这块内容不在主文档树里；宿主上的区域身份仍然有效。</p>
    <div ref="host" class="shadow-host" data-shadow-host></div>
  </section>
</template>
