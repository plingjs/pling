<script setup lang="ts">
// 演练台外壳。业务本身（TodoApp）一行没改，聊天入口是外面加的一层。
import TodoApp from "../src/components/TodoApp.vue";
import TodoChat from "../src/components/TodoChat.vue";
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />
    <p class="page__note">
      012：业务是纯 Vue 3 + 本地 state（7 个组件、零框架改动）；
      右下角的聊天入口是后加的独立一层 —— 它不认识 Todo，只跟 agent 会话打交道。
    </p>
    <TodoChat />
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #0f172a;
}
.page {
  max-width: 720px;
  margin: 0 auto;
  padding: 40px 20px;
}
.page__note {
  color: #94a3b8;
  font-size: 12px;
  text-align: center;
}
</style>
