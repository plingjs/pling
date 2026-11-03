<script setup lang="ts">
import { computed, ref } from "vue";
import type { Industry } from "../data/application";

const props = defineProps<{
  modelValue: string;
  options: readonly Industry[];
  loading: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
  load: [];
  select: [industry: Industry];
}>();

const open = ref(false);
const selected = computed(() => props.options.find((item) => item.id === props.modelValue));

function expand(): void {
  if (props.disabled) return;
  open.value = true;
  emit("load");
}

function toggle(): void {
  if (open.value) {
    open.value = false;
    return;
  }
  expand();
}

function choose(industry: Industry): void {
  emit("update:modelValue", industry.id);
  emit("select", industry);
  open.value = false;
}
</script>

<template>
  <div class="industry" v-scope="{ id: 'industry-picker', label: '行业选择' }">
    <button
      type="button"
      class="industry__trigger"
      :disabled="disabled"
      aria-label="所属行业"
      aria-haspopup="listbox"
      :aria-expanded="open"
      aria-controls="industry-options"
      @click="toggle"
      v-tool="{
        id: 'industry_open',
        kind: 'read',
        desc: '展开行业选择；展开后远程加载可选行业',
        run: expand,
        expect: { desc: '行业选项已加载', check: () => props.options.length > 0, timeout: 2_000 },
        available: () => (disabled ? '申请已提交，不能修改行业' : true),
      }"
    >
      <span>{{ selected?.name ?? "请选择行业" }}</span>
      <span aria-hidden="true">{{ open ? "▴" : "▾" }}</span>
    </button>

    <div v-if="open" id="industry-options" class="industry__menu" role="listbox" aria-label="远程行业选项">
      <p v-if="loading" class="industry__loading" role="status">正在加载行业选项…</p>
      <p v-else-if="options.length === 0" class="industry__empty" role="status">没有可用行业</p>
      <ul v-else>
        <li
          v-for="industry in options"
          :key="industry.id"
          v-record="{
            data: industry,
            id: industry.id,
            label: industry.name,
            fields: { 行业: industry.name, 代码: industry.code },
          }"
        >
          <button
            type="button"
            role="option"
            @click="choose(industry)"
            v-tool="{
              id: `choose_industry@industry:${industry.id}`,
              desc: `选择行业「${industry.name}」`,
              run: () => choose(industry),
            }"
          >
            <strong>{{ industry.name }}</strong>
            <span>{{ industry.code }}</span>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.industry {
  position: relative;
  min-width: 220px;
}
.industry__trigger {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  padding: 9px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #0f172a;
  text-align: left;
}
.industry__menu {
  position: absolute;
  z-index: 4;
  top: calc(100% + 6px);
  left: 0;
  width: 100%;
  padding: 6px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 12px 30px rgb(15 23 42 / 12%);
}
.industry__menu ul {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.industry__menu button {
  display: flex;
  justify-content: space-between;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #0f172a;
  text-align: left;
}
.industry__menu button:hover {
  background: #f0f9ff;
}
.industry__menu button span {
  color: #64748b;
  font-size: 12px;
}
.industry__loading,
.industry__empty {
  margin: 0;
  padding: 10px;
  color: #64748b;
  font-size: 13px;
}
</style>
