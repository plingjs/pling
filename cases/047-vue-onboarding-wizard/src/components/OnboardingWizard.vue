<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from "vue";
import { sensitive, useAgentState, usePling } from "@plingjs/vue";
import {
  INDUSTRIES,
  approverLabel,
  industryOf,
  isValidEmail,
  isValidPhone,
  makeApplication,
  nowText,
  type Application,
  type Industry,
  type TabName,
  type UploadedDocument,
  type WizardStep,
} from "../data/application";
import { history, recordHistory } from "../data/history";
import ApproverChain from "./ApproverChain.vue";
import FileDropZone from "./FileDropZone.vue";
import IndustrySelect from "./IndustrySelect.vue";
import ReviewDialog from "./ReviewDialog.vue";

const pi = usePling();
const application = reactive<Application>(makeApplication());

const industriesLoaded = ref(false);
const industryLoading = ref(false);
const reviewOpen = ref(false);
let industryTimer: ReturnType<typeof setTimeout> | null = null;

const industryOptions = computed(() => (industriesLoaded.value ? INDUSTRIES : []));
const selectedIndustry = computed(() => industryOf(application.industryId));
const isDraft = computed(() => application.status === "draft");

function loadIndustries(): void {
  if (industriesLoaded.value || industryLoading.value) return;
  industryLoading.value = true;
  industryTimer = setTimeout(() => {
    industriesLoaded.value = true;
    industryLoading.value = false;
    industryTimer = null;
    recordHistory("远程行业选项加载完成（5 个行业）");
  }, 350);
}

onUnmounted(() => {
  if (industryTimer) clearTimeout(industryTimer);
});

const companyReady = computed(
  () =>
    application.companyName.trim().length >= 2 &&
    Boolean(application.industryId) &&
    Number(application.employees) > 0,
);
const contactReady = computed(
  () =>
    application.contactName.trim().length >= 2 &&
    isValidEmail(application.contactEmail) &&
    isValidPhone(application.contactPhone),
);
const materialsReady = computed(() => Boolean(application.license && application.authorization));
const canSubmit = computed(() => companyReady.value && contactReady.value && materialsReady.value);

const stepReason = computed(() => {
  if (application.step === 1 && !companyReady.value) return "先填写企业名称、选择行业，并填写员工人数";
  if (application.step === 2 && !contactReady.value) return "先填写联系人姓名、有效邮箱和 11 位手机号";
  if (application.step === 3 && !materialsReady.value) return "先上传营业执照和授权书";
  return true;
});

function addHistory(text: string): void {
  recordHistory(text);
}

function nextStep(): void {
  if (!isDraft.value || stepReason.value !== true || application.step >= 3) return;
  application.step = (application.step + 1) as WizardStep;
  addHistory(`进入第 ${application.step} 步`);
}

function previousStep(): void {
  if (!isDraft.value || application.step <= 1) return;
  application.step = (application.step - 1) as WizardStep;
  addHistory(`返回第 ${application.step} 步`);
}

function selectIndustry(industry: Industry): void {
  application.industryId = industry.id;
  addHistory(`选择行业「${industry.name}」`);
}

function switchTab(tab: TabName): void {
  application.tab = tab;
}

function upload(slot: "license" | "authorization", document: UploadedDocument): void {
  application[slot] = document;
  addHistory(`上传${slot === "license" ? "营业执照" : "授权书"}：${document.fileName}`);
}

function moveApprover(from: number, to: number): void {
  const next = [...application.approvers];
  const [person] = next.splice(from, 1);
  if (!person) return;
  next.splice(to, 0, person);
  application.approvers = next;
  addHistory(`调整审批链：${approverLabel(person)} 移到第 ${to + 1} 位`);
}

function openReview(): void {
  if (!canSubmit.value || application.status !== "draft") return;
  reviewOpen.value = true;
  addHistory("打开提交前审核");
}

function closeReview(): void {
  reviewOpen.value = false;
  addHistory("关闭提交前审核");
}

function submitApplication(): void {
  if (!canSubmit.value || application.status !== "draft") return;
  application.status = "submitted";
  application.submittedAt = nowText();
  application.tab = "form";
  reviewOpen.value = false;
  addHistory("申请已提交，进入审批");
}

function withdrawApplication(): void {
  if (application.status !== "submitted") return;
  application.status = "draft";
  application.submittedAt = null;
  application.step = 1;
  application.tab = "form";
  addHistory("撤回申请，恢复为草稿");
}

function tabButton(id: string, tab: TabName): void {
  if (application.tab === tab) return;
  switchTab(tab);
}

useAgentState(
  "application",
  () => ({
    id: application.id,
    status: application.status,
    step: application.step,
    tab: application.tab,
    company: application.companyName,
    industry: selectedIndustry.value?.name ?? null,
    industryId: application.industryId || null,
    employees: application.employees,
    companyReady: companyReady.value,
    contactReady: contactReady.value,
    materialsReady: materialsReady.value,
    canSubmit: canSubmit.value,
    submittedAt: application.submittedAt,
  }),
  { description: "供应商入驻申请的当前步骤、表单完成度和提交状态" },
);

useAgentState(
  "contact",
  () => ({
    name: application.contactName,
    email: application.contactEmail,
    phone: sensitive(application.contactPhone, "token"),
  }),
  { description: "联系人信息；手机号只给代号，不给真值" },
);

useAgentState(
  "documents",
  () => ({
    license: application.license?.fileName ?? null,
    authorization: application.authorization?.fileName ?? null,
  }),
  { description: "营业执照和授权书的文件名，null 表示还没上传" },
);

useAgentState(
  "approval",
  () => ({
    order: application.approvers.map((person) => person.id),
    text: application.approvers.map(approverLabel),
  }),
  { description: "审批链当前顺序；顺序变化会影响后续审批流程" },
);
</script>

<template>
  <section class="wizard" :inert="reviewOpen ? true : undefined" :aria-hidden="reviewOpen ? 'true' : undefined">
    <header class="wizard__head">
      <div>
        <p class="eyebrow">供应商入驻</p>
        <h1>{{ application.id }} · {{ application.companyName || "未命名企业" }}</h1>
        <p v-if="selectedIndustry" class="wizard__meta">行业：{{ selectedIndustry.name }}</p>
      </div>
      <span class="status" role="status" aria-label="申请状态" :data-status="application.status">{{ application.status === "draft" ? "草稿" : "审核中" }}</span>
    </header>

    <nav class="tabs" role="tablist" aria-label="申请视图">
      <button
        type="button"
        role="tab"
        :aria-selected="application.tab === 'form'"
        :class="{ active: application.tab === 'form' }"
        @click="tabButton('tab_form', 'form')"
        v-tool="{ id: 'tab_form', kind: 'read', desc: '切换到申请资料页签', run: () => switchTab('form') }"
      >
        申请资料
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="application.tab === 'history'"
        :class="{ active: application.tab === 'history' }"
        @click="tabButton('tab_history', 'history')"
        v-tool="{ id: 'tab_history', kind: 'read', desc: '切换到审核记录页签', run: () => switchTab('history') }"
      >
        审核记录
      </button>
    </nav>

    <div
      v-if="application.tab === 'history'"
      class="history"
      role="region"
      aria-label="审核记录"
      v-scope="{ id: 'history', label: '审核记录' }"
    >
      <p v-if="history.length === 0" class="muted">还没有记录。</p>
      <ol v-else>
        <li v-for="entry in history" :key="entry.seq">
          <time>{{ entry.at }}</time>
          <span>{{ entry.text }}</span>
        </li>
      </ol>
    </div>

    <section v-else-if="application.status === 'submitted'" class="submitted" v-scope="{ id: 'submitted', label: '申请已提交' }">
      <h2>申请已提交，等待审批</h2>
      <p>提交时间：{{ application.submittedAt }}。审批链：{{ application.approvers.map(approverLabel).join(" → ") }}</p>
      <div class="submitted__actions">
        <button
          type="button"
          @click="switchTab('history')"
          v-tool="{ id: 'view_history', kind: 'read', desc: '查看这次申请的审核记录', run: () => switchTab('history') }"
        >
          查看审核记录
        </button>
        <button
          type="button"
          class="danger"
          @click="withdrawApplication"
          v-tool="{
            id: 'withdraw_application',
            kind: 'danger',
            confirm: true,
            desc: '撤回这次入驻申请并恢复为草稿',
            run: withdrawApplication,
          }"
        >
          撤回申请
        </button>
      </div>
    </section>

    <section v-else class="form" v-scope="{ id: 'onboarding-form', label: '入驻申请表单' }">
      <ol class="steps" aria-label="申请步骤">
        <li
          v-for="step in [1, 2, 3]"
          :key="step"
          :class="{ current: application.step === step, done: application.step > step }"
          :aria-current="application.step === step ? 'step' : undefined"
        >
          <span>{{ step }}</span>
          <strong>{{ step === 1 ? "企业信息" : step === 2 ? "联系人" : "材料与审批链" }}</strong>
        </li>
      </ol>

      <div v-if="application.step === 1" class="step-panel">
        <h2>企业信息</h2>
        <label class="field">
          <span>企业名称</span>
          <input
            v-model="application.companyName"
            placeholder="例如：北京晨光科技有限公司"
            v-tool="{ id: 'company_name', desc: '填写企业名称' }"
          />
        </label>
        <label class="field">
          <span>所属行业</span>
          <IndustrySelect
            v-model="application.industryId"
            :options="industryOptions"
            :loading="industryLoading"
            :disabled="!isDraft"
            @load="loadIndustries"
            @select="selectIndustry"
          />
        </label>
        <label class="field">
          <span>员工人数</span>
          <input
            v-model="application.employees"
            type="number"
            min="1"
            placeholder="例如：120"
            v-tool="{ id: 'employee_count', action: 'fill', desc: '填写员工人数（正整数）' }"
          />
        </label>
      </div>

      <div v-else-if="application.step === 2" class="step-panel">
        <h2>联系人</h2>
        <label class="field">
          <span>姓名</span>
          <input v-model="application.contactName" placeholder="例如：王小明" v-tool="{ id: 'contact_name', desc: '填写联系人姓名' }" />
        </label>
        <label class="field">
          <span>邮箱</span>
          <input
            v-model="application.contactEmail"
            type="email"
            placeholder="name@company.com"
            v-tool="{ id: 'contact_email', action: 'fill', desc: '填写联系人邮箱' }"
          />
        </label>
        <label class="field">
          <span>手机号</span>
          <input
            v-model="application.contactPhone"
            inputmode="tel"
            placeholder="11 位手机号"
            v-tool="{ id: 'contact_phone', action: 'fill', desc: '填写联系人手机号（11 位）' }"
          />
          <small class="muted">手机号不会原样进入模型上下文，只会给 <span v-pre>{{p:…}}</span> 代号。</small>
        </label>
      </div>

      <div v-else class="step-panel">
        <h2>材料与审批链</h2>
        <div class="uploads">
          <FileDropZone
            slot="license"
            label="营业执照"
            hint="PDF / PNG / JPG"
            :document="application.license"
            :disabled="!isDraft"
            @upload="(doc) => upload('license', doc)"
          />
          <FileDropZone
            slot="authorization"
            label="授权书"
            hint="PDF / PNG / JPG"
            :document="application.authorization"
            :disabled="!isDraft"
            @upload="(doc) => upload('authorization', doc)"
          />
        </div>

        <div class="chain-head">
          <div>
            <h3>审批链</h3>
            <p class="muted">直接拖拽排序，或使用每行的上移 / 下移按钮。</p>
          </div>
        </div>
        <ApproverChain :approvers="application.approvers" :disabled="!isDraft" @move="moveApprover" />
      </div>

      <footer class="wizard__footer">
        <button
          type="button"
          :disabled="application.step === 1"
          @click="previousStep"
          v-tool="{
            id: 'step_back',
            kind: 'read',
            desc: '返回上一步',
            run: previousStep,
            available: () => (application.step === 1 ? '已经是第一步' : true),
          }"
        >
          上一步
        </button>
        <button
          v-if="application.step < 3"
          type="button"
          :disabled="stepReason !== true"
          @click="nextStep"
          v-tool="{
            id: 'step_next',
            kind: 'read',
            desc: '进入下一步',
            run: nextStep,
            available: () => stepReason,
          }"
        >
          下一步
        </button>
        <button
          v-else
          type="button"
          :disabled="stepReason !== true"
          @click="openReview"
          v-tool="{
            id: 'open_review',
            kind: 'read',
            desc: '打开提交前审核（检查完整申请）',
            run: openReview,
            available: () => stepReason,
          }"
        >
          提交前检查
        </button>
      </footer>
    </section>
  </section>

  <ReviewDialog v-if="reviewOpen" :application="application" @confirm="submitApplication" @cancel="closeReview" />
</template>

<style scoped>
.wizard {
  width: min(900px, 100%);
  margin: 0 auto;
  padding: 24px;
  border: 1px solid #e2e8f0;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 20px 60px rgb(15 23 42 / 8%);
}
.wizard__head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
}
.eyebrow {
  margin: 0 0 6px;
  color: #0284c7;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.wizard h1 {
  margin: 0;
  color: #0f172a;
  font-size: 24px;
}
.wizard__meta {
  margin: 6px 0 0;
  color: #64748b;
  font-size: 12px;
}
.status {
  flex: none;
  padding: 6px 10px;
  border-radius: 999px;
  background: #e0f2fe;
  color: #0369a1;
  font-size: 12px;
  font-weight: 700;
}
.status[data-status="submitted"] {
  background: #dcfce7;
  color: #166534;
}
.tabs {
  display: flex;
  gap: 6px;
  margin: 20px 0;
  padding-bottom: 1px;
  border-bottom: 1px solid #e2e8f0;
}
.tabs button {
  padding: 8px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: #64748b;
  font-weight: 600;
}
.tabs button.active {
  border-bottom-color: #2e9df7;
  color: #0369a1;
}
.steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin: 0 0 22px;
  padding: 0;
  list-style: none;
}
.steps li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  background: #f8fafc;
  color: #94a3b8;
  font-size: 13px;
}
.steps li span {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: #e2e8f0;
  font-size: 12px;
}
.steps li.current {
  background: #f0f9ff;
  color: #0369a1;
}
.steps li.current span {
  background: #2e9df7;
  color: #fff;
}
.steps li.done {
  color: #166534;
}
.steps li.done span {
  background: #bbf7d0;
  color: #166534;
}
.step-panel {
  display: grid;
  gap: 16px;
}
.step-panel h2 {
  margin: 0;
  color: #0f172a;
  font-size: 18px;
}
.field {
  display: grid;
  gap: 6px;
  max-width: 460px;
}
.field > span {
  color: #334155;
  font-size: 13px;
  font-weight: 600;
}
.field input {
  padding: 9px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #0f172a;
}
.muted {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}
.uploads {
  display: grid;
  gap: 10px;
}
.chain-head {
  margin-top: 4px;
}
.chain-head h3 {
  margin: 0 0 4px;
  color: #0f172a;
  font-size: 16px;
}
.wizard__footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid #e2e8f0;
}
.wizard__footer button,
.submitted__actions button {
  padding: 9px 14px;
  border: 1px solid #cbd5e1;
  border-radius: 9px;
  background: #fff;
  color: #334155;
  font-weight: 600;
}
.wizard__footer button:last-child {
  border-color: #0284c7;
  background: #2e9df7;
  color: #fff;
}
.wizard__footer button:disabled {
  background: #e2e8f0;
  border-color: #e2e8f0;
  color: #94a3b8;
}
.history ol {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.history li {
  display: flex;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  background: #f8fafc;
  color: #334155;
  font-size: 13px;
}
.history time {
  flex: none;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}
.submitted {
  padding: 20px;
  border-radius: 14px;
  background: #f0fdf4;
  color: #166534;
}
.submitted h2 {
  margin: 0;
}
.submitted p {
  color: #3f6212;
  font-size: 13px;
  line-height: 1.7;
}
.submitted__actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.submitted__actions .danger {
  border-color: #fecaca;
  background: #fff;
  color: #b91c1c;
}
</style>
