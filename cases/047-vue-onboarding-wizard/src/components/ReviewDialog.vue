<script setup lang="ts">
import { computed } from "vue";
import { approverLabel, type Application } from "../data/application";

const props = defineProps<{
  application: Application;
}>();

const emit = defineEmits<{
  confirm: [];
  cancel: [];
}>();

const maskedPhone = computed(() => {
  const value = props.application.contactPhone;
  return value.length >= 7 ? `${value.slice(0, 3)}****${value.slice(-4)}` : value || "—";
});
</script>

<template>
  <div class="review" role="dialog" aria-modal="true" aria-labelledby="review-title">
    <div class="review__backdrop" aria-hidden="true" @click="emit('cancel')"></div>
    <section class="review__panel" v-scope="{ id: 'review', label: '提交前审核' }">
      <header>
        <p class="review__eyebrow">最终检查</p>
        <h2 id="review-title">确认提交供应商入驻申请</h2>
        <p>提交后资料会进入审批链，审批期间不能修改。</p>
      </header>

      <dl class="review__summary">
        <div><dt>企业名称</dt><dd>{{ application.companyName || "—" }}</dd></div>
        <div><dt>行业</dt><dd>{{ application.industryId || "—" }}</dd></div>
        <div><dt>员工人数</dt><dd>{{ application.employees || "—" }}</dd></div>
        <div><dt>联系人</dt><dd>{{ application.contactName || "—" }}</dd></div>
        <div><dt>邮箱</dt><dd>{{ application.contactEmail || "—" }}</dd></div>
        <div><dt>手机</dt><dd>{{ maskedPhone }}</dd></div>
        <div><dt>营业执照</dt><dd>{{ application.license?.fileName ?? "—" }}</dd></div>
        <div><dt>授权书</dt><dd>{{ application.authorization?.fileName ?? "—" }}</dd></div>
      </dl>

      <div class="review__chain">
        <strong>审批链</strong>
        <ol>
          <li v-for="person in application.approvers" :key="person.id">{{ approverLabel(person) }}</li>
        </ol>
      </div>

      <footer>
        <button
          type="button"
          class="review__cancel"
          @click="emit('cancel')"
          v-tool="{ id: 'review_cancel', kind: 'read', desc: '关闭提交前审核，继续修改资料' }"
        >
          继续修改
        </button>
        <button
          type="button"
          class="review__confirm"
          @click="emit('confirm')"
          v-tool="{
            id: 'review_confirm',
            kind: 'write',
            confirm: true,
            desc: '确认提交供应商入驻申请（提交后进入审批，资料锁定）',
            run: () => emit('confirm'),
            expect: { desc: '申请状态变成审核中', check: () => application.status === 'submitted' },
          }"
        >
          确认提交
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.review {
  position: fixed;
  z-index: 40;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
}
.review__backdrop {
  position: absolute;
  inset: 0;
  background: rgb(15 23 42 / 48%);
}
.review__panel {
  position: relative;
  width: min(620px, 100%);
  max-height: calc(100vh - 48px);
  overflow: auto;
  padding: 24px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(15 23 42 / 28%);
}
.review__eyebrow {
  margin: 0 0 6px;
  color: #2e9df7;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.review h2 {
  margin: 0;
  color: #0f172a;
}
.review header p:last-child {
  margin: 8px 0 0;
  color: #64748b;
  font-size: 13px;
}
.review__summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  margin: 20px 0;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
  background: #e2e8f0;
}
.review__summary div {
  padding: 10px 12px;
  background: #fff;
}
.review__summary dt {
  color: #64748b;
  font-size: 12px;
}
.review__summary dd {
  margin: 4px 0 0;
  color: #0f172a;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.review__chain {
  padding: 12px;
  border-radius: 10px;
  background: #f8fafc;
}
.review__chain ol {
  margin: 8px 0 0;
  padding-left: 20px;
  color: #334155;
}
.review footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}
.review footer button {
  padding: 9px 14px;
  border-radius: 9px;
  font-weight: 600;
}
.review__cancel {
  border: 1px solid #cbd5e1;
  background: #fff;
  color: #334155;
}
.review__confirm {
  border: 1px solid #0284c7;
  background: #2e9df7;
  color: #fff;
}
</style>
