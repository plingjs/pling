<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

/**
 * 自研下拉：**没有原生 `<select>`**，是一颗 trigger 按钮 + 展开后的按钮列表。
 *
 * 为什么要刻意这样写：真实的设计系统里，下拉几乎都是这么实现的（原生 select 没法改样式）。
 * 而「点 trigger → 选一项」是**多步交互**，框架的动作模型（一个声明 = 一次操作）无法自动完成，
 * 内层又找不到唯一的 `<select>` 可定位 —— 这正是 005 起就记录在案的组件语义缺口。
 *
 * 迁移结论（写在 TUTORIAL 里）：这种组件必须用 `run` 注入，把「选某一项」直接接到 store。
 */
const props = withDefaults(
  defineProps<{ modelValue: string; options: { value: string; label: string }[]; placeholder?: string }>(),
  { placeholder: "请选择" },
);
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const currentLabel = computed(
  () => props.options.find((option) => option.value === props.modelValue)?.label ?? props.placeholder,
);

function pick(value: string): void {
  emit("update:modelValue", value);
  open.value = false;
}

function onDocumentClick(event: MouseEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false;
}

onMounted(() => document.addEventListener("click", onDocumentClick));
onBeforeUnmount(() => document.removeEventListener("click", onDocumentClick));
</script>

<template>
  <div ref="root" class="pe-select">
    <button class="pe-select__trigger" type="button" @click="open = !open">
      {{ currentLabel }}
      <span class="pe-select__caret">▾</span>
    </button>
    <ul v-if="open" class="pe-select__list">
      <li v-for="option in options" :key="option.value">
        <button class="pe-select__option" type="button" @click="pick(option.value)">{{ option.label }}</button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.pe-select {
  position: relative;
  display: inline-block;
}
.pe-select__trigger {
  padding: 6px 10px;
  border: 1px solid #cfd6e4;
  border-radius: 6px;
  background: #fff;
  font-size: 13px;
  cursor: pointer;
}
.pe-select__list {
  position: absolute;
  z-index: 10;
  top: calc(100% + 4px);
  left: 0;
  min-width: 100%;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid #cfd6e4;
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 6px 18px rgb(0 0 0 / 12%);
}
.pe-select__option {
  width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  text-align: left;
  font-size: 13px;
  cursor: pointer;
}
.pe-select__option:hover {
  background: #eef3ff;
}
.pe-select__caret {
  color: #889;
}
</style>
