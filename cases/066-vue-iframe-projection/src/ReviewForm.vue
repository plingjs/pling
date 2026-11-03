<script setup lang="ts">
import { ref } from "vue";

defineProps<{
  title: string;
  hint: string;
  tone: "parent" | "frame";
}>();

const text = ref("");
const error = ref("");
const submitted = ref<string[]>([]);

function submit(): void {
  const value = text.value.trim();
  if (!value) {
    error.value = "请先填写审核意见";
    return;
  }
  error.value = "";
  submitted.value.push(value);
  text.value = "";
}

function clear(): void {
  text.value = "";
  error.value = "";
}
</script>

<template>
  <article class="review" :data-tone="tone">
    <header class="review__head">
      <div>
        <p class="review__eyebrow">{{ tone === "frame" ? "IFRAME DOCUMENT" : "PARENT DOCUMENT" }}</p>
        <h2>{{ title }}</h2>
      </div>
      <span class="review__badge">{{ submitted.length }} 条</span>
    </header>
    <p class="review__hint">{{ hint }}</p>

    <form class="review__form" v-feedback="error ? { id: 'required', message: error, field: 'text' } : null" @submit.prevent="submit">
      <label class="review__field">
        <span>审核意见</span>
        <input
          v-model="text"
          v-tool="{ id: 'draft', desc: '填写审核意见', action: 'fill' }"
          v-guide-target="'focus'"
          placeholder="输入意见后提交"
        />
      </label>
      <p v-if="error" class="review__error">{{ error }}</p>
      <div class="review__actions">
        <button class="review__submit" type="submit" v-tool="{ id: 'submit', desc: '提交审核意见' }">提交</button>
        <button class="review__clear" type="button" v-tool="{ id: 'clear', desc: '清空审核意见' }" @click="clear">清空</button>
      </div>
    </form>

    <ul v-if="submitted.length" class="review__list" data-submitted>
      <li v-for="(item, index) in submitted" :key="`${item}-${index}`">{{ item }}</li>
    </ul>
  </article>
</template>
