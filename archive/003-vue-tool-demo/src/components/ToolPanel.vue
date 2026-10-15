<script setup lang="ts">
import { reactive } from "vue";
import type { Toolkit } from "../toolkit/registry";
import type { ToolParam } from "../toolkit/types";

const props = defineProps<{ toolkit: Toolkit }>();

const values = reactive<Record<string, string>>({});
const key = (id: string, name: string): string => `${id}.${name}`;

function optionsOf(param: ToolParam): string[] {
  if (!param.options) return [];
  return typeof param.options === "function" ? param.options() : param.options;
}

function run(id: string, params: ToolParam[]): void {
  props.toolkit.invoke(
    id,
    params.map((param) => values[key(id, param.name)] ?? ""),
  );
}
</script>

<template>
  <section class="panel">
    <h2>工具面板（未来是 agent 的 tool）</h2>
    <p class="hint">每个按钮调用的都是左栏同一份函数，效果完全一致。</p>

    <div v-for="tool in toolkit.tools" :key="tool.meta.id" class="tool">
      <div class="head">
        <code>{{ tool.meta.id }}</code>
        <span class="desc">{{ tool.meta.description }}</span>
        <span class="calls">调用 {{ tool.calls }} 次</span>
      </div>
      <div class="body">
        <label v-for="param in tool.meta.params ?? []" :key="param.name">
          {{ param.label ?? param.name }}
          <select v-if="param.type === 'select'" v-model="values[key(tool.meta.id, param.name)]">
            <option value="">请选择…</option>
            <option v-for="option in optionsOf(param)" :key="option" :value="option">{{ option }}</option>
          </select>
          <input v-else v-model="values[key(tool.meta.id, param.name)]" />
        </label>
        <button type="button" @click="run(tool.meta.id, tool.meta.params ?? [])">运行</button>
      </div>
    </div>

    <h3>调用日志</h3>
    <ul class="log">
      <li v-for="(call, index) in toolkit.log" :key="index">
        <span class="src" :class="call.source">{{ call.source === "ui" ? "界面" : "面板" }}</span>
        <code>{{ call.id }}</code>({{ call.args.map((a) => JSON.stringify(a)).join(", ") }})
      </li>
    </ul>
  </section>
</template>

<style scoped>
.hint {
  color: #666;
}
.tool {
  border: 1px solid #ddd;
  border-radius: 6px;
  padding: 8px 12px;
  margin-bottom: 8px;
}
.head {
  display: flex;
  gap: 8px;
  align-items: baseline;
}
.desc {
  flex: 1;
  color: #444;
}
.calls {
  color: #888;
  font-size: 12px;
}
.body {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 6px;
}
.log {
  list-style: none;
  padding: 0;
  font-size: 13px;
}
.src {
  display: inline-block;
  min-width: 32px;
  padding: 0 6px;
  border-radius: 4px;
  color: #fff;
  font-size: 11px;
  text-align: center;
}
.src.ui {
  background: #2f7d32;
}
.src.panel {
  background: #1565c0;
}
</style>
