<script setup lang="ts">
import { onMounted, ref } from "vue";
import { counterStore, lab, setPriorityChooser } from "../state";
import DebouncedInput from "./DebouncedInput.vue";
import PrioritySelect from "./PrioritySelect.vue";

const selectRef = ref<{ choose: (value: string) => void } | null>(null);

onMounted(() => {
  setPriorityChooser((value) => selectRef.value?.choose(value));
});

function onContentInput(event: Event): void {
  lab.note = (event.target as HTMLElement).textContent ?? "";
}
</script>

<template>
  <div class="lab">
    <p>
      <label>1 原生 input：<input data-testid="sc1-input" v-model="lab.text" /></label>
    </p>
    <p>
      <button type="button" data-testid="sc2-btn" @click="lab.clicks += 1">
        2 原生 button（已点 {{ lab.clicks }} 次）
      </button>
    </p>
    <p>
      <label>3 自定义输入（失焦提交）：<DebouncedInput v-model="lab.custom" /></label>
    </p>
    <p>
      <label>4 自定义下拉：<PrioritySelect ref="selectRef" v-model="lab.priority" /></label>
    </p>
    <p>
      <label>
        5 回车提交（已提交 {{ lab.enters }} 次）：
        <input data-testid="sc5-input" v-model="lab.draft" @keydown.enter="lab.enters += 1" />
      </label>
    </p>
    <p>
      6 store 计数：<span data-testid="sc6-count">{{ counterStore.count }}</span>
    </p>
    <p>7 contenteditable 备注：</p>
    <div class="note" data-testid="sc7-note" contenteditable @input="onContentInput">{{ lab.note }}</div>
  </div>
</template>

<style scoped>
.lab > p {
  margin: 8px 0;
}
.note {
  min-height: 48px;
  border: 1px dashed #999;
  padding: 8px;
}
</style>
