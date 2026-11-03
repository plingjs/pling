<script setup lang="ts">
import ReviewForm from "./ReviewForm.vue";
</script>

<template>
  <section class="frame-shell" v-scope="{ id: 'review', label: '子页面审核区', description: '同源 iframe 里的审核区域' }">
    <ReviewForm
      title="子页面审核"
      hint="动作和区域都在 iframe 内声明，registry 由父页面显式共享。"
      tone="frame"
    />
  </section>
</template>
