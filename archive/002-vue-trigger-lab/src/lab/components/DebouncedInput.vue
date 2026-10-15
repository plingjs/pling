<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

// 只在「提交」（失焦）时才对外同步 —— 很多真实表单组件都这样
const draft = ref(props.modelValue);
watch(
  () => props.modelValue,
  (value) => {
    draft.value = value;
  },
);

function commit(): void {
  emit("update:modelValue", draft.value);
}
</script>

<template>
  <input data-testid="sc3-input" v-model="draft" @blur="commit" />
</template>
