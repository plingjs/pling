<script setup lang="ts">
import { computed, ref } from "vue";
import type { UploadedDocument } from "../data/application";

const props = defineProps<{
  slot: "license" | "authorization";
  label: string;
  hint: string;
  document: UploadedDocument | null;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  upload: [document: UploadedDocument];
}>();

const input = ref<HTMLInputElement | null>(null);
const dragging = ref(false);
const accepted = computed(() => /\.(pdf|png|jpe?g)$/i.test(props.document?.fileName ?? ""));

function upload(fileName: string): void {
  const name = fileName.trim();
  if (!name) throw new Error("文件名不能为空");
  if (!/\.(pdf|png|jpe?g)$/i.test(name)) throw new Error("只接受 PDF / PNG / JPG 文件");
  emit("upload", { fileName: name, sizeKb: Math.max(1, Math.round(name.length * 0.7)) });
}

function pick(): void {
  if (props.disabled) return;
  input.value?.click();
}

function onPick(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) upload(file.name);
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  if (props.disabled) return;
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  upload(file.name);
}
</script>

<template>
  <div
    class="drop"
    :class="{ 'drop--dragging': dragging, 'drop--ready': document }"
    @dragover.prevent="dragging = true"
    @dragleave="dragging = false"
    @drop.prevent="onDrop"
  >
    <input
      ref="input"
      type="file"
      accept=".pdf,.png,.jpg,.jpeg"
      :aria-label="`上传${label}文件`"
      hidden
      @change="onPick"
    />
    <div class="drop__body">
      <strong>{{ label }}</strong>
      <span v-if="document" class="drop__file">已选择：{{ document.fileName }}（{{ document.sizeKb }} KB）</span>
      <span v-else class="drop__empty">未上传 · {{ hint }}</span>
      <small v-if="document && !accepted" class="drop__bad" role="alert">文件类型不在允许范围内</small>
    </div>
    <button
      type="button"
      :disabled="disabled"
      @click="pick"
      v-tool="{
        id: `upload_${slot}`,
        kind: 'write',
        desc: `上传${label}（由业务接收文件名；真人可以选择本地文件，Agent 直接传文件名）`,
        params: [
          { name: 'filename', label: '文件名，例如 license-2026.pdf；只接受 PDF / PNG / JPG' },
        ],
        run: (args) => upload(String(args.filename ?? '')),
        available: () => (disabled ? '申请已提交，不能修改材料' : true),
      }"
    >
      {{ document ? "重新选择" : "选择文件" }}
    </button>
  </div>
</template>

<style scoped>
.drop {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px;
  border: 1px dashed #94a3b8;
  border-radius: 10px;
  background: #f8fafc;
}
.drop--dragging {
  border-color: #2e9df7;
  background: #f0f9ff;
}
.drop--ready {
  border-style: solid;
  border-color: #bae6fd;
}
.drop__body {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.drop__file {
  color: #0369a1;
  font-size: 13px;
}
.drop__empty {
  color: #64748b;
  font-size: 13px;
}
.drop__bad {
  color: #b91c1c;
}
.drop button {
  flex: none;
  padding: 7px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #0f172a;
}
</style>
