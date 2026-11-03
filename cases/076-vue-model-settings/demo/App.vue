<script setup lang="ts">
import { computed, ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import TodoApp from "../src/TodoApp.vue";

const pi = usePling();
const locale = computed(() => pi.ui.locale);
const mode = ref<"light" | "dark" | "auto">("light");
const brand = ref<"blue" | "teal">("blue");

const BRAND_TOKENS = {
  blue: { colorPrimary: "#2e9df7", colorPrimaryStrong: "#1677c8" },
  teal: { colorPrimary: "#0f766e", colorPrimaryStrong: "#115e59" },
} as const;

function setLocale(value: string): void {
  pi.ui.setLocale(value);
}

function setMode(value: "light" | "dark" | "auto"): void {
  mode.value = value;
  pi.ui.setTheme({ mode: value, tokens: BRAND_TOKENS[brand.value] });
}

function setBrand(value: "blue" | "teal"): void {
  brand.value = value;
  pi.ui.setTheme({ mode: mode.value, tokens: BRAND_TOKENS[value] });
}
</script>

<template>
  <main class="page">
    <section class="intro">
      <p class="eyebrow">Pling · model access</p>
      <h1>Connect the model without leaving the page</h1>
      <p class="lede">
        This page opts into <code>modelSettings: { mode: "byok", persist: "session" }</code> and diagnostics.
        Open the assistant and switch to Activity: model settings, the execution log, and diagnostics share one
        continuous surface. Saving a connection starts a new conversation; the key is never written to localStorage.
      </p>

      <div class="controls" aria-label="Pling UI controls">
        <div class="control">
          <span class="control__label">Language</span>
          <button type="button" :class="{ active: locale === 'en-US' }" @click="setLocale('en-US')">English</button>
          <button type="button" :class="{ active: locale === 'zh-CN' }" @click="setLocale('zh-CN')">中文</button>
        </div>
        <div class="control">
          <span class="control__label">Theme</span>
          <button type="button" :class="{ active: mode === 'light' }" @click="setMode('light')">Light</button>
          <button type="button" :class="{ active: mode === 'dark' }" @click="setMode('dark')">Dark</button>
          <button type="button" :class="{ active: mode === 'auto' }" @click="setMode('auto')">Auto</button>
        </div>
        <div class="control">
          <span class="control__label">Brand token</span>
          <button type="button" :class="{ active: brand === 'blue' }" @click="setBrand('blue')">Blue</button>
          <button type="button" :class="{ active: brand === 'teal' }" @click="setBrand('teal')">Teal</button>
        </div>
      </div>

      <p class="status">
        locale=<code>{{ pi.ui.locale }}</code>
        · theme=<code>{{ pi.ui.resolvedTheme }}</code>
        · launcher class=<code>demo-brand-launcher</code>
        · model settings=<code>byok / session</code>
      </p>
    </section>

    <TodoApp />

    <AgentDock
      debug
      :model-settings="{ mode: 'byok', persist: 'session' }"
      :quick="['Add a task called Read one chapter', 'Mark Water the plants as done']"
    />
  </main>
</template>

<style scoped>
.page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(320px, 420px);
  gap: 24px;
  max-width: 1080px;
  margin: 0 auto;
  padding: 40px 20px 96px;
}
.intro {
  grid-column: 1 / -1;
}
.eyebrow {
  margin: 0 0 8px;
  color: #2e9df7;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.intro h1 {
  margin: 0;
  font-size: clamp(28px, 4vw, 44px);
  letter-spacing: -0.03em;
}
.lede {
  max-width: 720px;
  margin: 12px 0 24px;
  color: #475569;
  line-height: 1.65;
}
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  padding: 16px;
  border: 1px solid #dbe6f2;
  border-radius: 14px;
  background: #fff;
}
.control {
  display: flex;
  align-items: center;
  gap: 6px;
}
.control__label {
  margin-right: 4px;
  color: #64748b;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
}
.control button {
  padding: 6px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 999px;
  background: #fff;
  color: #334155;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.control button.active {
  border-color: #2e9df7;
  background: #eaf6ff;
  color: #1677c8;
}
.status {
  margin: 14px 0 0;
  color: #64748b;
  font-size: 13px;
}
.status code {
  padding: 2px 6px;
  border-radius: 5px;
  background: #eaf1f9;
  color: #334155;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
@media (max-width: 760px) {
  .page {
    grid-template-columns: 1fr;
  }
}
</style>
