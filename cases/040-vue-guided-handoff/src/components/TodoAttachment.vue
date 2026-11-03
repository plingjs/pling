<script setup lang="ts">
/**
 * 附件区 —— 「这一步只能人来」的典型，也是 S17 的两步指引。
 *
 * 浏览器不允许脚本替用户打开文件选择器（安全边界），所以「上传」天生不是
 * 一个能模拟的动作。这里用 **handoff** 表达：
 *   · 模型仍然可以发起「上传附件」这件事（它知道该办）；
 *   · 框架不替你点，而是把每一步的目标**圈出来**（S17 + 存在感）；
 *   · 人按「选择文件 → 确认文件名」两步走，最后再由 `expect` 确认附件真的在了。
 *
 * 注意这里没有任何「高亮」相关的代码 —— 圈哪、怎么圈，是框架根据执行目标自己画的。
 */
import { ref } from "vue";
import { useTodos } from "../composables/todos";

const todos = useTodos();
const { attachment, attachmentError } = todos;

const fileInput = ref<HTMLInputElement | null>(null);

function openPicker(): void {
  fileInput.value?.click();
}

function onPick(event: Event): void {
  const input = event.target as HTMLInputElement;
  todos.setAttachment(input.files?.[0] ?? null);
  // 允许再次选择同一个文件（否则 change 不会再触发）
  input.value = "";
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
</script>

<template>
  <div
    class="attach"
    v-scope="{
      id: 'attachment',
      label: '附件区',
      description: '给当前待办上传附件；选文件必须由用户本人完成',
    }"
  >
    <button
      type="button"
      class="attach__zone"
      :class="{ 'is-filled': attachment }"
      @click="openPicker"
      v-tool="{
        id: 'upload_attachment',
        desc: '给当前待办上传一个附件（需要用户自己选择文件）',
        kind: 'write',
        handoff: {
          reason: '请按两步完成附件上传',
          steps: [
            { text: '点击高亮的「上传附件」，选择要上传的文件', highlight: 'upload_attachment' },
            { text: '确认文件名和大小无误，然后点「我已完成」', highlight: 'attachment_name' },
          ],
          expect: {
            desc: '附件已经选好',
            check: () => todos.attachment.value !== null,
            timeout: 3000,
          },
        },
      }"
    >
      <span class="attach__icon" aria-hidden="true">{{ attachment ? "✓" : "＋" }}</span>
      <span v-if="attachment" class="attach__name" v-guide-target="'attachment_name'">{{ attachment.name }}</span>
      <span v-else class="attach__name">上传附件（发票 / 截图）</span>
      <span v-if="attachment" class="attach__meta">{{ sizeLabel(attachment.size) }}</span>
    </button>

    <input ref="fileInput" class="attach__input" type="file" @change="onPick" />

    <button
      v-if="attachment"
      type="button"
      class="attach__remove"
      v-tool="{ id: 'remove_attachment', desc: '移除当前附件', kind: 'write' }"
      @click="todos.clearAttachment()"
    >
      移除
    </button>

    <p v-if="attachmentError" class="attach__error">{{ attachmentError }}</p>
  </div>
</template>

<style scoped>
.attach {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  background: #f8fafc;
}
.attach__zone {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #475569;
  font-size: 13px;
  cursor: pointer;
}
.attach__zone:hover {
  border-color: #2e9df7;
  color: #0369a1;
}
.attach__zone.is-filled {
  border-color: #2e9df7;
  background: #eff8ff;
  color: #0369a1;
}
.attach__icon {
  font-size: 14px;
  line-height: 1;
}
.attach__meta {
  color: #94a3b8;
  font-size: 12px;
}
.attach__input {
  display: none;
}
.attach__remove {
  padding: 4px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #fff;
  color: #64748b;
  font-size: 12px;
  cursor: pointer;
}
.attach__error {
  flex-basis: 100%;
  margin: 0;
  color: #b91c1c;
  font-size: 12px;
}
</style>
