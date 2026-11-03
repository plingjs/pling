<script setup lang="ts">
import { ref } from "vue";

// 自定义下拉：根元素是 <span>，不是原生 <select>。
// 对 agent 来说这是"低保真度"元素——DOM 模拟（给 select 赋值）无效，
// 必须在声明里提供 run（见 OrderAdmin.vue），或由 Agent 点开再选。
defineProps<{ modelValue: string; options: { value: string; label: string }[] }>();
const emit = defineEmits<{ "update:modelValue": [string] }>();

const open = ref(false);

function choose(value: string): void {
  emit("update:modelValue", value);
  open.value = false;
}

defineExpose({ choose });
</script>

<template>
  <span class="status-select">
    <button
      type="button"
      class="trigger"
      aria-label="按状态筛选"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="open = !open"
    >
      {{ options.find((o) => o.value === modelValue)?.label ?? "全部状态" }}
    </button>
    <span v-if="open" class="menu" role="listbox" aria-label="状态选项">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        role="option"
        :aria-selected="option.value === modelValue"
        @click="choose(option.value)"
      >
        {{ option.label }}
      </button>
    </span>
  </span>
</template>

<style scoped>
.status-select {
  position: relative;
  display: inline-block;
}
.menu {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  background: #fff;
  border: 1px solid #ccc;
  border-radius: 4px;
}
.menu button {
  border: 0;
  background: none;
  text-align: left;
  padding: 4px 12px;
}
</style>
