<script setup lang="ts">
import { ref } from "vue";

const props = defineProps<{
  title: string;
  hint: string;
  tone: "left" | "right";
}>();

const text = ref("");
const error = ref("");
const items = ref<string[]>([]);

const draftTool = {
  id: "draft",
  desc: `填写「${props.title}」的审核意见`,
  action: "fill" as const,
  params: [{ name: "text", label: "审核意见" }],
};

const submitTool = {
  id: "submit",
  desc: `保存「${props.title}」的审核意见`,
  available: () => (text.value.trim() ? true : "审核意见为空，先填写内容"),
};

const verifyTool = {
  id: "verify",
  desc: `请本人核对「${props.title}」的审核位置`,
  handoff: {
    reason: "这一步需要本人确认高亮位置",
    steps: [
      { text: "确认光圈落在本岛输入框", highlight: "focus" },
      { text: "再确认本岛保存按钮", highlight: "submit" },
    ],
  },
};

function submit(): void {
  const value = text.value.trim();
  if (!value) {
    error.value = "请先填写审核意见";
    return;
  }
  items.value.push(value);
  text.value = "";
  error.value = "";
}
</script>

<template>
  <section
    class="island"
    :class="`island--${tone}`"
    :data-island="tone"
    v-scope="{ id: 'form', label: title, description: hint, role: 'form' }"
  >
    <header class="island__head">
      <span class="badge">Vue · {{ tone }}</span>
      <h2>{{ title }}</h2>
    </header>

    <p class="island__hint">{{ hint }}</p>

    <div class="composer">
      <input
        v-model="text"
        :aria-label="`${title}审核意见`"
        placeholder="输入审核意见"
        data-pling-field="text"
        v-tool="draftTool"
        v-guide-target="'focus'"
        :data-input="tone"
      />
      <button v-tool="submitTool" @click="submit" :data-submit="tone">保存</button>
    </div>

    <p
      v-if="error"
      class="feedback"
      role="alert"
      data-pling-field="text"
      :data-feedback="tone"
      v-feedback="{ id: 'required', message: error, field: 'text' }"
    >{{ error }}</p>

    <button class="verify" v-tool="verifyTool" :data-verify="tone">需要本人核对</button>

    <ul class="rows" :data-list="tone">
      <li v-for="(item, index) in items" :key="`${item}-${index}`">{{ item }}</li>
    </ul>
  </section>
</template>
