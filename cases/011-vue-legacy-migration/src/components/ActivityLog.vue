<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useActivityStore } from "../stores/activityStore";

const activity = useActivityStore();
const { entries } = storeToRefs(activity);
</script>

<template>
  <section class="activity">
    <h3>最近操作</h3>
    <ol>
      <li v-for="entry in entries" :key="entry.seq">
        <code>{{ entry.id }}</code>
        <span :class="entry.ok ? 'ok' : 'bad'">{{ entry.ok ? "成功" : "失败" }}</span>
        <span class="detail">{{ entry.detail }}</span>
      </li>
    </ol>
    <p v-if="!entries.length" class="empty">还没有操作。</p>
  </section>
</template>

<style scoped>
.activity {
  margin-top: 16px;
}
.activity h3 {
  margin: 0 0 6px;
  font-size: 14px;
}
.activity ol {
  height: 200px;
  margin: 0;
  padding: 8px 8px 8px 28px;
  overflow: auto;
  border: 1px solid #e3e8f0;
  border-radius: 8px;
  font-size: 13px;
}
.activity li {
  margin-bottom: 2px;
}
.activity .ok {
  margin: 0 6px;
  color: #2e7d32;
}
.activity .bad {
  margin: 0 6px;
  color: #c62828;
}
.activity .detail {
  color: #889;
}
.activity .empty {
  color: #889;
  font-size: 13px;
}
</style>
