<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { SurfaceDescription } from "@plingjs/surface";
import type { ExecResult } from "@plingjs/core";
import { createSurfaceClient, SurfaceClientError, type SurfaceClient } from "../surface/protocol";
import { createBroadcastTransport, SURFACE_CHANNEL } from "../surface/transport";
import { highestPending, shownOrders } from "../surface/tasks";

interface LogEntry {
  at: string;
  kind: "request" | "result" | "error";
  text: string;
}

const status = ref<"connecting" | "connected" | "error">("connecting");
const description = ref<SurfaceDescription | null>(null);
const busy = ref(false);
const requests = ref(0);
const contextChars = ref(0);
const answer = ref("等待页面响应…");
const logs = ref<LogEntry[]>([]);
let client: SurfaceClient | null = null;
let transport: ReturnType<typeof createBroadcastTransport> | null = null;

const capabilities = computed(() => description.value?.capabilities ?? []);
const recordCount = computed(() => description.value?.context.recordsTotal ?? 0);
const shown = computed(() => (description.value ? shownOrders(description.value) : 0));

function log(kind: LogEntry["kind"], text: string): void {
  logs.value.unshift({ at: new Date().toLocaleTimeString(), kind, text });
  if (logs.value.length > 40) logs.value.pop();
}

function fail(error: unknown): string {
  if (error instanceof SurfaceClientError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

async function refresh(): Promise<SurfaceDescription> {
  if (!client) throw new Error("尚未连接页面");
  requests.value += 1;
  const next = await client.describe();
  description.value = next;
  contextChars.value = JSON.stringify(next).length;
  return next;
}

async function run(label: string, job: () => Promise<string>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  answer.value = "执行中…";
  log("request", label);
  try {
    answer.value = await job();
    status.value = "connected";
    log("result", answer.value);
  } catch (error) {
    answer.value = fail(error);
    log("error", answer.value);
  } finally {
    busy.value = false;
  }
}

function resultError(result: ExecResult): string | null {
  if ("error" in result) return `${result.error.code}: ${result.error.message}`;
  return null;
}

const findHighest = (): string => {
  const top = description.value ? highestPending(description.value) : null;
  return top
    ? `金额最高的待审批订单是 ${top.id}（${top.customer}，¥${top.amount}）`
    : "当前可见记录里没有待审批订单";
};

async function connect(): Promise<void> {
  client?.close();
  transport?.close();
  transport = createBroadcastTransport(SURFACE_CHANNEL);
  client = createSurfaceClient({ transport, timeoutMs: 4_000 });
  status.value = "connecting";
  answer.value = "正在连接业务页面…";
  try {
    await refresh();
    status.value = "connected";
    answer.value = "已连接页面能力面。可以执行下面的任务。";
    log("result", `describe 成功：${capabilities.value.length} 条能力，${recordCount.value} 条记录`);
  } catch (error) {
    status.value = "error";
    answer.value = fail(error);
    log("error", answer.value!);
  }
}

onMounted(connect);

onUnmounted(() => {
  client?.close();
  transport?.close();
});
</script>

<template>
  <main class="agent">
    <header class="agent__header">
      <div>
        <p class="agent__eyebrow">外部 Agent · 本地脚本客户端</p>
        <h1>我刚从页面拿到能力契约，而不是 DOM 选择器。</h1>
        <p class="agent__intro">
          这是另一个标签页。它只通过 <code>pling.surface/0.1</code> 的
          <code>describe / invoke</code> 工作；没有 Vue 实例、没有 store、没有页面 DOM。
        </p>
      </div>
      <div class="agent__connection">
        <span class="agent__status" :class="`is-${status}`">
          {{ status === "connected" ? "已连接" : status === "connecting" ? "连接中" : "连接失败" }}
        </span>
        <button v-if="status === 'error'" type="button" class="agent__retry" @click="connect">重新连接</button>
      </div>
    </header>

    <section class="agent__metrics">
      <div><strong>{{ capabilities.length }}</strong><span>能力</span></div>
      <div><strong>{{ recordCount }}</strong><span>可引用记录</span></div>
      <div><strong>{{ shown }}</strong><span>当前筛选结果</span></div>
      <div><strong>{{ requests }}</strong><span>协议往返</span></div>
      <div><strong>{{ contextChars }}</strong><span>最近上下文字符</span></div>
    </section>

    <div class="agent__grid">
      <section class="agent__actions">
        <h2>任务</h2>
        <button type="button" :disabled="busy" @click="run('describe', async () => { await refresh(); return findHighest(); })">
          1. 找出金额最高的待审批订单
        </button>
        <button
          type="button"
          :disabled="busy"
          @click="run('approve highest', async () => {
            const next = await refresh();
            const top = highestPending(next);
            if (!top) return '没有待审批订单';
            answer.value = `已请求审批 ${top.id}，等待业务页面确认…`;
            const result = await client!.invoke(
              'approve@order',
              { record: top.id },
              { timeoutMs: 120_000 },
            );
            const problem = resultError(result);
            if (problem) throw new Error(problem);
            await refresh();
            return `已请求页面确认并审批 ${top.id}`;
          })"
        >
          2. 审批金额最高的待审批订单
        </button>
        <button
          type="button"
          :disabled="busy"
          @click="run('search Globex', async () => {
            await client!.invoke('search_query', { text: 'Globex' });
            await client!.invoke('search_enter', { key: 'Enter' });
            const next = await refresh();
            return `搜索 Globex 后当前显示 ${shownOrders(next)} 条订单`;
          })"
        >
          3. 搜索 Globex 并读取结果数
        </button>
        <button
          type="button"
          :disabled="busy"
          @click="run('clear filters', async () => {
            await client!.invoke('search_query', { text: '' });
            await client!.invoke('search_enter', { key: 'Enter' });
            await client!.invoke('set_status', { value: 'all' });
            const next = await refresh();
            return `已清空筛选，当前显示 ${shownOrders(next)} 条订单`;
          })"
        >
          4. 清空筛选，回到全量列表
        </button>

        <p class="agent__note">
          审批动作会在业务页面弹出确认面板。外部 Agent 不能自己点“同意”——
          确认发生在页面侧，由真人完成。
        </p>
      </section>

      <section class="agent__capabilities">
        <h2>describe() 返回的能力</h2>
        <ul>
          <li v-for="capability in capabilities" :key="capability.id">
            <code>{{ capability.id }}{{ capability.record ? '(record)' : '' }}</code>
            <span>{{ capability.effect }}</span>
            <em v-if="capability.approval === 'ask' || capability.approval === 'always'">需确认</em>
          </li>
          <li v-if="!capabilities.length" class="empty">等待页面能力…</li>
        </ul>
        <p class="agent__answer" data-testid="agent-answer">{{ answer }}</p>
      </section>
    </div>

    <section class="agent__log">
      <h2>协议日志</h2>
      <ol>
        <li v-for="(entry, index) in logs" :key="`${entry.at}-${index}`" :class="entry.kind">
          <time>{{ entry.at }}</time>
          <span>{{ entry.text }}</span>
        </li>
      </ol>
    </section>
  </main>
</template>

<style scoped>
:global(body) {
  margin: 0;
  background: #07111f;
  color: #e2e8f0;
  font-family: ui-sans-serif, system-ui, sans-serif;
}
:global(*) { box-sizing: border-box; }
.agent {
  max-width: 1080px;
  margin: 0 auto;
  padding: 34px 24px 80px;
}
.agent__header {
  display: flex;
  gap: 24px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 26px;
  border: 1px solid #1e3a5f;
  border-radius: 18px;
  background: linear-gradient(135deg, #0b1f36, #082f49);
}
.agent__eyebrow {
  margin: 0 0 8px;
  color: #38bdf8;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
h1 { margin: 0 0 12px; font-size: clamp(24px, 4vw, 38px); line-height: 1.15; }
.agent__intro { max-width: 680px; margin: 0; color: #94a3b8; line-height: 1.65; }
code { color: #7dd3fc; font-family: ui-monospace, SFMono-Regular, monospace; }
.agent__status {
  flex: none;
  padding: 7px 10px;
  border-radius: 999px;
  background: #334155;
  color: #cbd5e1;
  font-size: 12px;
}
.agent__status.is-connected { background: #064e3b; color: #a7f3d0; }
.agent__status.is-error { background: #7f1d1d; color: #fecaca; }
.agent__connection { display: flex; flex: none; flex-direction: column; gap: 7px; align-items: flex-end; }
.agent__retry { width: auto; padding: 6px 10px; font-size: 11px; text-align: center; }
.agent__metrics {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin: 14px 0;
}
.agent__metrics div {
  display: flex;
  flex-direction: column;
  padding: 14px;
  border: 1px solid #1e293b;
  border-radius: 12px;
  background: #0f172a;
}
.agent__metrics strong { color: #f8fafc; font-size: 22px; }
.agent__metrics span { color: #64748b; font-size: 11px; }
.agent__grid {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 14px;
  margin-top: 14px;
}
.agent__actions,
.agent__capabilities,
.agent__log {
  padding: 20px;
  border: 1px solid #1e293b;
  border-radius: 16px;
  background: #0b1324;
}
h2 { margin: 0 0 14px; font-size: 14px; color: #cbd5e1; }
.agent__actions { display: flex; flex-direction: column; gap: 9px; }
button {
  width: 100%;
  padding: 11px 13px;
  border: 1px solid #1e40af;
  border-radius: 9px;
  background: #0c4a6e;
  color: #e0f2fe;
  text-align: left;
  cursor: pointer;
}
button:hover:not(:disabled) { border-color: #38bdf8; background: #075985; }
button:disabled { cursor: wait; opacity: 0.55; }
.agent__note { margin: 8px 0 0; color: #64748b; font-size: 12px; line-height: 1.6; }
.agent__capabilities ul { margin: 0; padding: 0; list-style: none; }
.agent__capabilities li {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 7px 0;
  border-bottom: 1px solid #172033;
  font-size: 12px;
}
.agent__capabilities li span { margin-left: auto; color: #64748b; }
.agent__capabilities li em { color: #fbbf24; font-size: 10px; font-style: normal; }
.agent__capabilities li.empty { color: #64748b; }
.agent__answer {
  margin: 16px 0 0;
  padding: 13px;
  border-radius: 10px;
  background: #082f49;
  color: #bae6fd;
  font-size: 13px;
  line-height: 1.6;
}
.agent__log { margin-top: 14px; }
.agent__log ol { max-height: 240px; overflow: auto; margin: 0; padding-left: 22px; }
.agent__log li { margin-bottom: 6px; color: #94a3b8; font-size: 12px; }
.agent__log time { margin-right: 9px; color: #475569; font-family: ui-monospace, monospace; }
.agent__log li.result span { color: #a7f3d0; }
.agent__log li.error span { color: #fca5a5; }
@media (max-width: 760px) {
  .agent__metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .agent__grid { grid-template-columns: 1fr; }
  .agent__header { display: block; }
  .agent__status { display: inline-block; margin-top: 14px; }
}
</style>
