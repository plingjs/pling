<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { createExecutor, createPolicy } from "@plingjs/core";
import {
  createSurface,
  SURFACE_PROTOCOL,
  type SurfaceAuditEvent,
  type SurfaceSession,
} from "@plingjs/surface";
import { usePling } from "@plingjs/vue";
import {
  createDelegationClient,
  DelegationClientError,
  toSurfaceSession,
  type DelegationCredentialView,
  type DelegationEventConnection,
  type DelegationEventState,
  type DelegationInvalidationEvent,
  type IssuedDelegation,
} from "../../demo/delegation/client";

const READ_SCOPE = ["search_tickets", "filter_all", "filter_open", "filter_progress"] as const;
const WRITE_SCOPE = [...READ_SCOPE, "close_ticket@ticket"] as const;
const EXPOSED_SCOPE = WRITE_SCOPE;
type InstanceId = "A" | "B";

const pi = usePling();
const clients: Record<InstanceId, ReturnType<typeof createDelegationClient>> = {
  A: createDelegationClient({ baseUrl: "/delegation-a" }),
  B: createDelegationClient({ baseUrl: "/delegation-b" }),
};
const executor = createExecutor({ registry: pi.registry, policy: createPolicy(null) });

const credential = shallowRef<DelegationCredentialView | null>(null);
const user = ref("");
const selectedInstance = ref<InstanceId>("A");
const sessionShared = ref(false);
const scopeMode = ref<"read" | "write">("write");
const ttlMode = ref<"10m" | "10s">("10m");
const selectedTicket = ref("T-1001");
const busy = ref(false);
const note = ref("尚未签发。先签发一份短期委托，再让外部 Agent 调用页面能力。");
const errorText = ref("");
const now = ref(Date.now());
const events = ref<SurfaceAuditEvent[]>([]);
const previousTokenAvailable = ref(false);
const tokenPresent = ref(false);
const eventStates = ref<Record<InstanceId, DelegationEventState>>({ A: "closed", B: "closed" });
const eventsOn = ref(false);
const lastEvent = ref("");

let token: string | null = null;
let previousToken: string | null = null;
let verifiedSession: SurfaceSession | null = null;
let requestSeq = 0;
let ticker: ReturnType<typeof setInterval> | null = null;
const eventConnections: Partial<Record<InstanceId, DelegationEventConnection>> = {};

const currentClient = computed(() => clients[selectedInstance.value]);
const remoteInstance = computed<InstanceId>(() => (selectedInstance.value === "A" ? "B" : "A"));

const surface = createSurface({
  registry: pi.registry,
  execute: (id, args) => executor.execute(id, args),
  app: "case051-ticket-delegation",
  expose: EXPOSED_SCOPE,
  session: () => verifiedSession,
  rateLimit: { maxRequests: 40, windowMs: 60_000 },
  replay: { windowMs: 5 * 60_000 },
  onAudit: (event) => {
    events.value = [event, ...events.value].slice(0, 8);
  },
});

const expiresText = computed(() => {
  const value = credential.value;
  if (!value) return "—";
  if (value.revokedAt !== undefined) return "已撤销";
  const remaining = value.expiresAt - now.value;
  if (remaining <= 0) return "已过期";
  if (remaining < 60_000) return `${Math.ceil(remaining / 1000)} 秒`;
  return `${Math.ceil(remaining / 60_000)} 分钟`;
});

const statusText = computed(() => {
  const value = credential.value;
  if (!value) return "未签发";
  if (value.revokedAt !== undefined) return "已撤销";
  if (value.expiresAt <= now.value) return "已过期";
  return "有效";
});

const scopeText = computed(() => {
  const actual = credential.value?.scope;
  if (actual) return actual.includes("close_ticket@ticket") ? "读取 + 关闭工单" : "只读搜索 / 筛选";
  return scopeMode.value === "write" ? "读取 + 关闭工单" : "只读搜索 / 筛选";
});
const maskedTokenText = computed(() => (tokenPresent.value ? "已签发 · 只驻留当前页面内存" : "未签发"));
function eventStateText(instance: InstanceId): string {
  switch (eventStates.value[instance]) {
    case "open":
      return "已连接";
    case "connecting":
      return "连接中";
    case "reconnecting":
      return "重连中";
    case "unavailable":
      return "不可用";
    default:
      return "已暂停";
  }
}

function setToken(next: string | null): void {
  token = next;
  tokenPresent.value = next !== null;
}

function applyCredential(next: DelegationCredentialView): void {
  credential.value = next;
  verifiedSession = toSurfaceSession(next);
}

function clearCredential(): void {
  credential.value = null;
  verifiedSession = null;
}

async function loadSession(): Promise<boolean> {
  try {
    // 必须先用 A 建立 Cookie，再让 B 验证；并行请求时两边都可能以为“还没有会话”，
    // 从而各自签发不同的用户 Cookie。
    const first = await clients.A.ensureSession();
    const second = await clients.B.ensureSession();
    if (first.userId !== second.userId) {
      throw new Error("两个实例没有识别出同一个签名会话");
    }
    user.value = first.userId;
    sessionShared.value = true;
    return true;
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error);
    return false;
  }
}

function handleInvalidation(instance: InstanceId, event: DelegationInvalidationEvent): void {
  lastEvent.value = `${instance} · ${event.reason === "rotated" ? "轮换" : "撤销"} · ${event.sessionId.slice(0, 18)}…`;
  const current = credential.value;
  if (!current || current.credentialId !== event.credentialId) return;
  // A / B 两条 SSE 会收到同一个跨实例事件；已经失效后只更新最后来源，不重复改写提示。
  if (current.revokedAt !== undefined) return;

  // 事件只携带关联 id，不携带 token。当前页收到自己这份凭证的失效事件时立即
  // 把 verifiedSession 标成 revoked；下一次 Surface 调用会在 executor 之前拒绝。
  applyCredential({ ...current, revokedAt: event.at });
  note.value =
    event.reason === "rotated"
      ? `收到实例 ${instance} 的跨实例轮换事件：旧 token 已被替换，本页立即失效。`
      : `收到实例 ${instance} 的跨实例撤销事件：当前会话已立即失效。`;
}

function connectEvents(): void {
  if (eventConnections.A || eventConnections.B) return;
  for (const instance of ["A", "B"] as const) {
    try {
      eventConnections[instance] = clients[instance].openEvents(
        (event) => handleInvalidation(instance, event),
        (state) => {
          eventStates.value[instance] = state;
        },
      );
    } catch (error) {
      eventStates.value[instance] = "unavailable";
      lastEvent.value = error instanceof Error ? error.message : String(error);
    }
  }
  eventsOn.value = Boolean(eventConnections.A || eventConnections.B);
}

function disconnectEvents(): void {
  for (const instance of ["A", "B"] as const) {
    eventConnections[instance]?.close();
    delete eventConnections[instance];
  }
  eventsOn.value = false;
  eventStates.value = { A: "closed", B: "closed" };
}

function toggleEvents(): void {
  if (eventsOn.value) disconnectEvents();
  else connectEvents();
}

async function issue(): Promise<void> {
  busy.value = true;
  errorText.value = "";
  try {
    const instance = selectedInstance.value;
    const client = clients[instance];
    const session = await client.ensureSession();
    user.value = session.userId;
    const issued: IssuedDelegation = await client.issue({
      agentId: "codex-local",
      scope: scopeMode.value === "write" ? WRITE_SCOPE : READ_SCOPE,
      ttlMs: ttlMode.value === "10s" ? 10_000 : 10 * 60_000,
    });
    setToken(issued.token);
    previousToken = null;
    previousTokenAvailable.value = false;
    applyCredential(await client.introspect(token));
    lastEvent.value = `${instance} · 新凭证已签发`;
    note.value = `已通过实例 ${instance} 签发并完成 introspect；页面已据此构造 SurfaceSession。`;
  } catch (error) {
    clearCredential();
    setToken(null);
    errorText.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
    now.value = Date.now();
  }
}

async function refresh(): Promise<void> {
  if (!token) return;
  busy.value = true;
  errorText.value = "";
  const instance = selectedInstance.value;
  const client = clients[instance];
  let nextToken: string | null = null;
  try {
    const rotated = await client.refresh(token);
    nextToken = rotated.token;
    const verified = await client.introspect(nextToken);
    previousToken = token;
    previousTokenAvailable.value = true;
    setToken(nextToken);
    applyCredential(verified);
    note.value = `已通过实例 ${instance} 轮换 token；旧 token 立即失效，sessionId / delegationId 保持不变。`;
  } catch (error) {
    // refresh 可能已经在服务端成功，只是后续 introspect 失败；此时旧 token 已失效，
    // 不能继续信任旧的 SurfaceSession。
    if (nextToken) {
      previousToken = token;
      previousTokenAvailable.value = true;
      setToken(nextToken);
      clearCredential();
    }
    errorText.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
    now.value = Date.now();
  }
}

async function revoke(): Promise<void> {
  if (!token) return;
  busy.value = true;
  errorText.value = "";
  try {
    const instance = selectedInstance.value;
    applyCredential(await clients[instance].revoke(token));
    note.value = `实例 ${instance} 已撤销；之后同一份 SurfaceSession 会 fail-closed。`;
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
    now.value = Date.now();
  }
}

/** 仅用于演示：直接让另一个“客户端”撤销，不应用本地响应，等待 SSE 广播。 */
async function simulateRemoteRevoke(): Promise<void> {
  if (!token) return;
  busy.value = true;
  errorText.value = "";
  const instance = remoteInstance.value;
  try {
    await clients[instance].revoke(token);
    if (credential.value?.revokedAt !== undefined && eventsOn.value) {
      // SSE 可能先于 revoke 响应到达，此时不能把“已收到广播”的说明覆盖回等待状态。
      note.value = `实例 ${instance} 已撤销；跨实例 SSE 已把当前会话立即标记为失效。`;
    } else {
      note.value = eventsOn.value
        ? `实例 ${instance} 已撤销，等待 SSE 广播把当前会话标记为失效。`
        : `事件流已暂停；下一次 Surface 调用仍会通过实例 ${selectedInstance.value} 的 introspect 发现撤销。`;
    }
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
    now.value = Date.now();
  }
}

async function verifyPreviousToken(): Promise<void> {
  if (!previousToken) return;
  errorText.value = "";
  try {
    await currentClient.value.introspect(previousToken);
    note.value = "旧 token 仍然可用——这不符合预期。";
  } catch (error) {
    const code = error instanceof DelegationClientError ? error.code : "UNKNOWN";
    note.value = `旧 token 已被拒绝：${code}。`;
  }
}

async function syncSessionFromBackend(): Promise<void> {
  if (!token) {
    verifiedSession = null;
    return;
  }
  try {
    applyCredential(await currentClient.value.introspect(token));
  } catch (error) {
    if (!(error instanceof DelegationClientError) || !credential.value) {
      verifiedSession = null;
      return;
    }
    if (error.code === "DELEGATION_REVOKED") {
      applyCredential({ ...credential.value, revokedAt: Date.now() });
    } else if (error.code === "DELEGATION_EXPIRED") {
      applyCredential({ ...credential.value, expiresAt: Date.now() });
    } else {
      verifiedSession = null;
      if (error.code === "DELEGATION_INVALID_CREDENTIAL") {
        setToken(null);
        clearCredential();
      }
    }
  }
}

function requestId(): string {
  requestSeq += 1;
  return `demo_${Date.now().toString(36)}_${requestSeq}`;
}

async function describe(): Promise<void> {
  busy.value = true;
  errorText.value = "";
  const instance = selectedInstance.value;
  try {
    await syncSessionFromBackend();
    const response = await surface.handle({
      protocol: SURFACE_PROTOCOL,
      id: requestId(),
      method: "describe",
    });
    if (!response.ok) {
      errorText.value = `${response.error.code} · ${response.error.message}`;
      return;
    }
    note.value = `实例 ${instance} describe 成功：当前 Agent 能看到 ${response.result.capabilities.length} 个能力。`;
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
    now.value = Date.now();
  }
}

async function closeTicket(): Promise<void> {
  busy.value = true;
  errorText.value = "";
  const instance = selectedInstance.value;
  try {
    await syncSessionFromBackend();
    const response = await surface.handle({
      protocol: SURFACE_PROTOCOL,
      id: requestId(),
      method: "invoke",
      capability: "close_ticket@ticket",
      input: { record: selectedTicket.value },
    });
    if (!response.ok) {
      errorText.value = `${response.error.code} · ${response.error.message}`;
      return;
    }
    note.value = `实例 ${instance} invoke 成功：外部 Agent 关闭了 ${selectedTicket.value}。`;
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
    now.value = Date.now();
  }
}

onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1_000);
  void loadSession().then((connected) => {
    if (connected) connectEvents();
  });
});

onUnmounted(() => {
  if (ticker) clearInterval(ticker);
  disconnectEvents();
});
</script>

<template>
  <aside class="delegation" aria-labelledby="delegation-title">
    <header class="delegation__header">
      <div>
        <p class="eyebrow">EXTERNAL AGENT</p>
        <h2 id="delegation-title">委托凭证 · 多实例</h2>
      </div>
      <span class="status" :class="`status--${statusText}`">{{ statusText }}</span>
    </header>

    <p class="lede">
      两个独立凭证进程共享持久化与签名会话。A 撤销、B 立即收到事件；任选实例调用前
      仍会 introspect，token 不进入 Surface。
    </p>

    <div class="form-row form-row--instance">
      <label>
        <span>本次 API 实例</span>
        <select v-model="selectedInstance" :disabled="busy" aria-label="选择 API 实例">
          <option value="A">实例 A · 5211</option>
          <option value="B">实例 B · 5212</option>
        </select>
      </label>
      <label>
        <span>共享会话</span>
        <strong>{{ sessionShared ? "A = B · 同一用户" : "检查中…" }}</strong>
      </label>
    </div>

    <div class="form-row">
      <label>
        <span>Agent</span>
        <strong>codex-local</strong>
      </label>
      <label>
        <span>本次 scope</span>
        <select v-model="scopeMode" :disabled="busy">
          <option value="write">读取 + 关闭工单</option>
          <option value="read">只读搜索 / 筛选</option>
        </select>
      </label>
      <label>
        <span>有效期</span>
        <select v-model="ttlMode" :disabled="busy">
          <option value="10m">10 分钟</option>
          <option value="10s">10 秒（演示过期）</option>
        </select>
      </label>
    </div>

    <div class="actions">
      <button type="button" class="primary" :disabled="busy" @click="issue">签发委托</button>
      <button type="button" :disabled="busy || !token" @click="refresh">轮换 token</button>
      <button type="button" class="danger" :disabled="busy || !token" @click="revoke">撤销</button>
    </div>
    <div class="broadcast-row">
      <button type="button" :disabled="busy" @click="toggleEvents">
        {{ eventsOn ? "暂停事件流" : "恢复事件流" }}
      </button>
      <button type="button" :disabled="busy || !token" @click="simulateRemoteRevoke">
        在实例 {{ remoteInstance }} 撤销
      </button>
      <span>SSE：A {{ eventStateText("A") }} · B {{ eventStateText("B") }}</span>
    </div>

    <dl class="facts">
      <div><dt>用户</dt><dd>{{ user || "连接中…" }}</dd></div>
      <div><dt>API 实例</dt><dd>实例 {{ selectedInstance }}</dd></div>
      <div><dt>凭证</dt><dd>{{ maskedTokenText }}</dd></div>
      <div><dt>delegation</dt><dd><code>{{ credential?.delegationId ?? "—" }}</code></dd></div>
      <div><dt>session</dt><dd><code>{{ credential?.sessionId ?? "—" }}</code></dd></div>
      <div><dt>scope</dt><dd>{{ scopeText }}</dd></div>
      <div><dt>剩余</dt><dd>{{ expiresText }}</dd></div>
      <div><dt>广播</dt><dd>{{ lastEvent || "等待事件" }}</dd></div>
    </dl>

    <div class="surface-call">
      <div class="surface-call__title">
        <span>模拟外部 Agent</span>
        <span>经实例 {{ selectedInstance }} · Surface</span>
      </div>
      <div class="surface-call__row">
        <button type="button" :disabled="busy" @click="describe">读取能力清单</button>
        <select v-model="selectedTicket" :disabled="busy" aria-label="选择要关闭的工单">
          <option v-for="id in ['T-1001', 'T-1002', 'T-1003', 'T-1004', 'T-1005']" :key="id">{{ id }}</option>
        </select>
        <button type="button" class="primary" :disabled="busy" @click="closeTicket">关闭所选工单</button>
      </div>
      <button
        v-if="previousTokenAvailable"
        type="button"
        class="link-button"
        :disabled="busy"
        @click="verifyPreviousToken"
      >
        验证轮换前的旧 token
      </button>
    </div>

    <p v-if="errorText" class="feedback feedback--error" role="alert">{{ errorText }}</p>
    <p v-else class="feedback" role="status">{{ note }}</p>

    <div v-if="events.length" class="audit">
      <div class="audit__title">最近协议事件 <span>仅元数据，不含 token / 参数</span></div>
      <ul>
        <li v-for="event in events" :key="`${event.requestId}-${event.at}`">
          <code>{{ event.capability ?? event.method }}</code>
          <span>{{ event.outcome }}<template v-if="event.code"> · {{ event.code }}</template></span>
        </li>
      </ul>
    </div>
  </aside>
</template>

<style scoped>
.delegation {
  padding: 23px;
  border: 1px solid #d9e5f2;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 18px 50px rgb(15 67 118 / 8%);
}

.delegation__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.eyebrow {
  margin: 0 0 5px;
  color: #2e9df7;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
}

h2 {
  margin: 0;
  color: #12263a;
  font-size: 22px;
  letter-spacing: -0.035em;
}

.status {
  padding: 4px 9px;
  border-radius: 999px;
  background: #edf2f7;
  color: #6e8192;
  font-size: 10px;
  font-weight: 750;
  white-space: nowrap;
}

.status--有效 {
  background: #e4f7ed;
  color: #18794e;
}

.status--已撤销,
.status--已过期 {
  background: #ffedef;
  color: #b73749;
}

.lede {
  margin: 12px 0 17px;
  color: #6d8295;
  font-size: 12px;
  line-height: 1.65;
}

code {
  color: #287bbd;
  font-size: 11px;
  word-break: break-all;
}

.form-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
}

.form-row--instance {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-bottom: 9px;
}

.form-row label {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.form-row label > span {
  color: #8195a8;
  font-size: 10px;
}

.form-row strong,
select {
  box-sizing: border-box;
  width: 100%;
  min-height: 34px;
  padding: 7px 8px;
  border: 1px solid #dbe8f4;
  border-radius: 8px;
  background: #f9fcff;
  color: #244057;
  font: inherit;
  font-size: 11px;
}

.form-row strong {
  display: flex;
  align-items: center;
  font-weight: 650;
}

.actions,
.surface-call__row {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 12px;
}

.broadcast-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-top: 8px;
}

.broadcast-row button {
  padding: 5px 8px;
  font-size: 10px;
}

.broadcast-row span {
  color: #8a9eb0;
  font-size: 10px;
}

button {
  padding: 8px 10px;
  border: 1px solid #d3e3f2;
  border-radius: 8px;
  background: #f9fcff;
  color: #2b78b7;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

button.primary {
  border-color: #2e9df7;
  background: #2e9df7;
  color: #fff;
}

button.danger {
  border-color: #f0c8ce;
  color: #b73749;
}

button:disabled {
  cursor: default;
  opacity: 0.48;
}

.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  margin: 16px 0 0;
  padding: 13px;
  border-radius: 11px;
  background: #f6faff;
}

.facts div {
  min-width: 0;
}

.facts dt {
  margin-bottom: 3px;
  color: #92a4b5;
  font-size: 9px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.facts dd {
  margin: 0;
  overflow: hidden;
  color: #36526a;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.surface-call {
  margin-top: 15px;
  padding-top: 14px;
  border-top: 1px dashed #dce8f3;
}

.surface-call__title,
.audit__title {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  color: #547087;
  font-size: 10px;
  font-weight: 700;
}

.surface-call__title span:last-child,
.audit__title span {
  color: #9aabba;
  font-weight: 400;
}

.surface-call__row select {
  width: auto;
  min-width: 90px;
}

.link-button {
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #2c85c8;
  font-size: 10px;
}

.feedback {
  min-height: 28px;
  margin: 14px 0 0;
  padding: 9px 10px;
  border-radius: 8px;
  background: #f5f9fd;
  color: #657d91;
  font-size: 11px;
  line-height: 1.5;
}

.feedback--error {
  background: #fff2f3;
  color: #a83e4c;
}

.audit {
  margin-top: 12px;
}

.audit ul {
  display: grid;
  gap: 5px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.audit li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fafcff;
  color: #8296a8;
  font-size: 10px;
}

@media (max-width: 720px) {
  .form-row,
  .facts {
    grid-template-columns: 1fr;
  }
}
</style>
