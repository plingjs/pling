<script setup lang="ts">
import { ref } from "vue";
import { useAgentState } from "@plingjs/vue";

interface Note {
  id: string;
  text: string;
}

const draft = ref("");
const notes = ref<Note[]>([]);
let seq = 0;

useAgentState(
  "summary",
  () => ({ total: notes.value.length, last: notes.value[notes.value.length - 1]?.text ?? null }),
  { description: "Vue 岛当前的草稿条数与最后一条内容" },
);

const draftTool = {
  id: "draft",
  desc: "填写 Vue 岛的草稿内容",
  action: "fill" as const,
  params: [{ name: "text", label: "草稿内容" }],
};

const submitTool = {
  id: "submit",
  desc: "保存 Vue 岛输入框里的草稿",
  action: "click" as const,
  available: () => (draft.value.trim() ? true : "输入框为空，先填写草稿"),
};

const quickTool = {
  id: "quick",
  desc: "用一条示例草稿自动完成「填写 + 保存」的 Vue 复合动作",
  steps: [
    { action: "draft", args: { text: "来自 Vue 复合动作的示例草稿" }, desc: "填写草稿" },
    { action: "submit", desc: "保存草稿" },
  ],
};

function submit(): void {
  const text = draft.value.trim();
  if (!text) return;
  notes.value.push({ id: `item-${++seq}`, text });
  draft.value = "";
}

function quick(): void {
  draft.value = "来自 Vue 复合动作的示例草稿";
  submit();
}
</script>

<template>
  <section
    class="island island--vue"
    data-island="vue"
    v-scope="{ id: 'inbox', label: 'Vue 草稿', description: '三岛都使用局部区域 id inbox', role: 'form' }"
  >
    <header class="island__head">
      <span class="badge badge--vue">Vue</span>
      <h2>会议草稿</h2>
    </header>

    <div class="composer">
      <input v-model="draft" aria-label="Vue 草稿" placeholder="写一条草稿" v-tool="draftTool" data-vue-input />
      <button v-tool="submitTool" @click="submit" data-vue-submit>保存</button>
      <button class="ghost" v-tool="quickTool" @click="quick" data-vue-quick>一键示例</button>
    </div>

    <ul class="rows" data-vue-notes>
      <li v-for="note in notes" :key="note.id" class="row" v-record="note">
        <span class="row__text">{{ note.text }}</span>
      </li>
    </ul>
  </section>
</template>
