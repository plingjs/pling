<script setup lang="ts">
import { ref } from "vue";
import TodoHost from "../src/lab/components/TodoHost.vue";
import { runMatrix, STRATEGY_LABEL, type RowResult, type Strategy } from "../src/lab/scenarios";

const strategies: Strategy[] = ["dom", "inject", "method"];
const rows = ref<RowResult[] | null>(null);

function run(): void {
  rows.value = runMatrix();
}

function mark(row: RowResult, strategy: Strategy): string {
  const cell = row.cells.find((c) => c.strategy === strategy);
  if (!cell || cell.expected === undefined) return "·";
  return cell.changed ? "✅" : "❌";
}
</script>

<template>
  <main>
    <h1>pageelf · Vue 触发保真度实验</h1>
    <p>下面是一个 Vue TODO，混入了不同层级的控件。点「跑实验」看每条触发路径的成败。</p>

    <TodoHost />

    <p><button type="button" @click="run">跑实验</button></p>

    <table v-if="rows">
      <thead>
        <tr>
          <th>场景</th>
          <th v-for="s in strategies" :key="s">{{ STRATEGY_LABEL[s] }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td>{{ row.title }}</td>
          <td v-for="s in strategies" :key="s">{{ mark(row, s) }}</td>
        </tr>
      </tbody>
    </table>
  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 24px;
}
table {
  border-collapse: collapse;
  margin-top: 16px;
}
th,
td {
  border: 1px solid #ccc;
  padding: 6px 12px;
  text-align: center;
}
</style>
