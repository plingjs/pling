<script setup lang="ts">
/**
 * 自研输入框：根元素是 `<label>` 包装层，真正的 `<input>` 在内层。
 *
 * 这是组件库里最常见的结构，也是「DOM 模拟到底点哪儿」问题的来源：
 * `v-tool` 会落在 `<label>` 上，而 `<label>` 不是原生可交互元素。
 * 好在 007 起框架会自动往下找内层唯一的原生 `input`（fidelity = auto），迁移时不用写 `target`。
 */
withDefaults(defineProps<{ modelValue?: string; placeholder?: string; label?: string }>(), {
  modelValue: "",
  placeholder: "",
  label: "",
});

const emit = defineEmits<{ "update:modelValue": [value: string]; enter: [] }>();

function onInput(event: Event): void {
  emit("update:modelValue", (event.target as HTMLInputElement).value);
}
</script>

<template>
  <label class="pe-input">
    <span v-if="label" class="pe-input__label">{{ label }}</span>
    <input
      class="pe-input__field"
      :value="modelValue"
      :placeholder="placeholder"
      @input="onInput"
      @keydown.enter="emit('enter')"
    />
  </label>
</template>

<style scoped>
.pe-input {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pe-input__label {
  color: #667;
  font-size: 13px;
}
.pe-input__field {
  padding: 6px 10px;
  border: 1px solid #cfd6e4;
  border-radius: 6px;
  font-size: 13px;
}
</style>
