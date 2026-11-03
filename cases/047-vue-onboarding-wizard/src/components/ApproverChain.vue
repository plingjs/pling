<script setup lang="ts">
import { ref } from "vue";
import type { Approver } from "../data/application";

const props = defineProps<{
  approvers: readonly Approver[];
  disabled?: boolean;
}>();

const emit = defineEmits<{
  move: [from: number, to: number];
}>();

const dragFrom = ref<number | null>(null);
const over = ref<number | null>(null);

function move(from: number, to: number): void {
  if (props.disabled) return;
  if (from < 0 || to < 0 || from >= props.approvers.length || to >= props.approvers.length || from === to) return;
  emit("move", from, to);
}

function onDragStart(index: number, event: DragEvent): void {
  if (props.disabled) return;
  dragFrom.value = index;
  event.dataTransfer?.setData("text/plain", String(index));
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onDrop(index: number, event: DragEvent): void {
  const raw = event.dataTransfer?.getData("text/plain");
  const from = dragFrom.value ?? (raw ? Number(raw) : null);
  dragFrom.value = null;
  over.value = null;
  if (from !== null && Number.isInteger(from)) move(from, index);
}
</script>

<template>
  <ol class="chain" aria-label="审批链，可拖拽排序">
    <li
      v-for="(person, index) in approvers"
      :key="person.id"
      class="chain__item"
      :class="{ 'chain__item--over': over === index, 'chain__item--disabled': disabled }"
      draggable="true"
      @dragstart="onDragStart(index, $event)"
      @dragover.prevent="over = index"
      @dragleave="over = null"
      @drop.prevent="onDrop(index, $event)"
      @dragend="dragFrom = null; over = null"
      v-record="{
        data: person,
        id: person.id,
        label: `${person.name}（${person.role}）`,
        fields: { 姓名: person.name, 角色: person.role, 顺序: index + 1 },
      }"
    >
      <span class="chain__grip" aria-hidden="true">⠿</span>
      <span class="chain__order">{{ index + 1 }}</span>
      <span class="chain__person">
        <strong>{{ person.name }}</strong>
        <small>{{ person.role }}</small>
      </span>
      <span class="chain__buttons">
        <button
          type="button"
          :disabled="disabled || index === 0"
          @click="move(index, index - 1)"
          v-tool="{
            id: `move_up@approver:${person.id}`,
            kind: 'write',
            desc: `把${person.name}在审批链里上移一位`,
            run: () => move(index, index - 1),
            available: () => (disabled ? '申请已提交，不能调整审批链' : index === 0 ? '已经是第一位' : true),
          }"
        >
          上移
        </button>
        <button
          type="button"
          :disabled="disabled || index === approvers.length - 1"
          @click="move(index, index + 1)"
          v-tool="{
            id: `move_down@approver:${person.id}`,
            kind: 'write',
            desc: `把${person.name}在审批链里下移一位`,
            run: () => move(index, index + 1),
            available: () => (disabled ? '申请已提交，不能调整审批链' : index === approvers.length - 1 ? '已经是最后一位' : true),
          }"
        >
          下移
        </button>
      </span>
    </li>
  </ol>
</template>

<style scoped>
.chain {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.chain__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #fff;
  cursor: grab;
}
.chain__item--over {
  border-color: #2e9df7;
  background: #f0f9ff;
}
.chain__item--disabled {
  cursor: default;
  opacity: 0.72;
}
.chain__grip {
  color: #94a3b8;
  letter-spacing: -2px;
}
.chain__order {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: #e0f2fe;
  color: #0369a1;
  font-size: 12px;
  font-weight: 700;
}
.chain__person {
  display: grid;
  gap: 2px;
  flex: 1;
}
.chain__person small {
  color: #64748b;
}
.chain__buttons {
  display: flex;
  gap: 6px;
}
.chain__buttons button {
  padding: 5px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  background: #fff;
  color: #334155;
  font-size: 12px;
}
.chain__buttons button:disabled {
  color: #cbd5e1;
}
</style>
