<script setup lang="ts">
import ReviewForm from "../src/ReviewForm.vue";
</script>

<template>
  <main class="page-shell">
    <header class="hero">
      <p class="eyebrow">PLING · SHADOW DOM PROJECTION</p>
      <h1>一条身份，穿过影子边界</h1>
      <p class="lede">
        左右两个审核表单使用同一份业务组件。右侧表单实际挂载在
        <code>ShadowRoot</code> 里，动作、反馈与指引目标仍归到宿主上的
        <code>shadow/review</code> 区域。
      </p>
    </header>

    <section class="grid">
      <section
        class="panel panel--light"
        v-scope="{ id: 'light', label: '主文档审核区', description: '普通 DOM 中的审核区域' }"
      >
        <header class="panel__head">
          <div>
            <p class="panel__eyebrow">MAIN DOCUMENT</p>
            <h2>主文档区域</h2>
          </div>
          <span class="panel__badge">page/light</span>
        </header>
        <p class="panel__hint">这组声明与右侧完全同名，由适配器命名空间分开。</p>
        <ReviewForm
          title="主文档审核"
          hint="普通 DOM：区域与动作在同一个树里。"
          tone="light"
        />
      </section>

      <div id="shadow-slot"></div>
    </section>

    <div id="inspector-slot"></div>
  </main>
</template>
