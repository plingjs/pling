<script setup lang="ts">
import { ref } from "vue";

defineProps<{ modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const open = ref(false);
const options = ["低", "中", "高"];

function choose(value: string): void {
  emit("update:modelValue", value);
  open.value = false;
}

// 对外暴露的方法（对应「组件方法」这条触发路径）
defineExpose({ choose, options });
</script>

<template>
  <span class="priority-select">
    <button type="button" data-testid="sc4-trigger" @click="open = !open">
      {{ modelValue || "选择优先级" }}
    </button>
    <span v-if="open">
      <button
        v-for="option in options"
        :key="option"
        type="button"
        :data-testid="`sc4-opt-${option}`"
        @click="choose(option)"
      >
        {{ option }}
      </button>
    </span>
  </span>
</template>
