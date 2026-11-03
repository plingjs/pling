<script setup lang="ts">
/**
 * 案例 028：带校验的新建订单表单。
 *
 * 业务侧只多做了两件事：
 *   1. 给输入 / 提交按钮加 `v-tool`（让 agent 能操作）；
 *   2. 把校验错误写成 `v-feedback`（让 agent 知道为什么没提交成功）。
 *
 * 输入上的 `aria-invalid` / `aria-errormessage` 会被框架自动收集 ——
 * 即使不写 `v-feedback`，标准的无障碍表单也能把错误交给模型。
 */
import { computed, reactive, ref } from "vue";
import { useAgentState } from "@plingjs/vue";

interface Order {
  id: string;
  customer: string;
  amount: number;
  due: string;
}

const orders = ref<Order[]>([]);
const customer = ref("");
const amount = ref<string | number>("");
const due = ref("");
const success = ref("");
let sequence = 0;

const errors = reactive<{ customer?: string; amount?: string; due?: string }>({});

function today(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function validate(): boolean {
  delete errors.customer;
  delete errors.amount;
  delete errors.due;

  if (!customer.value.trim()) errors.customer = "客户不能为空";
  const value = Number(amount.value);
  if (!Number.isFinite(value) || value <= 0) errors.amount = "金额必须大于 0";

  const parsed = parseDate(due.value);
  if (!parsed) errors.due = "回款日必须是 YYYY-MM-DD 的真实日期";
  else if (parsed.getTime() < today().getTime()) errors.due = "回款日不能早于今天";

  return Object.keys(errors).length === 0;
}

/** 显式反馈：一条字段错误一条，区域 / 字段都进入模型上下文。 */
const feedback = computed(() =>
  (["customer", "amount", "due"] as const)
    .filter((field) => errors[field])
    .map((field) => ({
      id: `intake_${field}`,
      message: errors[field]!,
      field,
      severity: "error" as const,
    })),
);

function submit(): void {
  success.value = "";
  if (!validate()) return;
  const order: Order = {
    id: `SO-${2000 + ++sequence}`,
    customer: customer.value.trim(),
    amount: Number(amount.value),
    due: due.value,
  };
  orders.value = [order, ...orders.value];
  success.value = `订单 ${order.id} 已创建`;
  customer.value = "";
  amount.value = "";
  due.value = "";
}

useAgentState(
  "intake",
  () => ({
    values: { customer: customer.value, amount: amount.value, due: due.value },
    errors: { ...errors },
    orderCount: orders.value.length,
  }),
  "新建订单表单的当前值与校验结果",
);

</script>

<template>
  <section
    class="intake"
    v-scope="{ id: 'intake_form', label: '新建订单表单', role: 'form', description: '填写客户、金额与回款日，校验通过后创建订单' }"
  >
    <header class="intake__head">
      <h1>新建订单</h1>
      <p>提交空表单会得到结构化反馈；修正后可以再次提交。</p>
    </header>

    <form class="intake__form" @submit.prevent="submit">
      <label class="field">
        <span>客户</span>
        <input
          id="customer"
          v-model="customer"
          data-pling-field="customer"
          :aria-invalid="errors.customer ? 'true' : undefined"
          :aria-errormessage="errors.customer ? 'customer-error' : undefined"
          placeholder="例如：华远科技"
          v-tool="{ id: 'order_customer', action: 'fill', desc: '填写客户名称（必填）' }"
        />
        <small v-if="errors.customer" id="customer-error" class="field__error">{{ errors.customer }}</small>
      </label>

      <label class="field">
        <span>金额</span>
        <input
          id="amount"
          v-model.number="amount"
          data-pling-field="amount"
          type="number"
          min="0"
          :aria-invalid="errors.amount ? 'true' : undefined"
          :aria-errormessage="errors.amount ? 'amount-error' : undefined"
          placeholder="例如：3200"
          v-tool="{ id: 'order_amount', action: 'fill', desc: '填写订单金额（必须大于 0）' }"
        />
        <small v-if="errors.amount" id="amount-error" class="field__error">{{ errors.amount }}</small>
      </label>

      <label class="field">
        <span>回款日</span>
        <input
          id="due"
          v-model="due"
          data-pling-field="due"
          type="date"
          :aria-invalid="errors.due ? 'true' : undefined"
          :aria-errormessage="errors.due ? 'due-error' : undefined"
          v-tool="{ id: 'order_due', action: 'fill', desc: '填写预计回款日（YYYY-MM-DD，不能早于今天）' }"
        />
        <small v-if="errors.due" id="due-error" class="field__error">{{ errors.due }}</small>
      </label>

      <!-- 显式反馈：模型不用去猜红字是什么意思，field 直接告诉它该改哪里。 -->
      <div v-feedback="feedback" class="intake__feedback">
        <p v-for="item in feedback" :key="item.id">• {{ item.message }}</p>
      </div>

      <button
        type="submit"
        class="intake__submit"
        v-tool="{ id: 'order_submit', desc: '提交新建订单表单（校验失败时页面会给出反馈）', run: submit }"
      >
        创建订单
      </button>
    </form>

    <p v-if="success" class="intake__success" role="status">{{ success }}</p>

    <div v-if="orders.length" class="intake__list">
      <h2>已创建</h2>
      <table>
        <thead>
          <tr><th>订单号</th><th>客户</th><th>金额</th><th>回款日</th></tr>
        </thead>
        <tbody>
          <tr v-for="order in orders" :key="order.id" v-record="order">
            <td>{{ order.id }}</td>
            <td>{{ order.customer }}</td>
            <td>¥{{ order.amount }}</td>
            <td>{{ order.due }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.intake {
  padding: 24px;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 12px 32px rgb(15 23 42 / 6%);
}
.intake__head h1 {
  margin: 0 0 6px;
  font-size: 22px;
}
.intake__head p {
  margin: 0 0 18px;
  color: #64748b;
  font-size: 13px;
}
.intake__form {
  display: grid;
  gap: 12px;
}
.field {
  display: grid;
  gap: 5px;
  color: #334155;
  font-size: 13px;
}
.field input {
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 14px;
}
.field input[aria-invalid="true"] {
  border-color: #dc2626;
  outline-color: #dc2626;
}
.field__error {
  color: #b91c1c;
}
.intake__feedback {
  color: #b91c1c;
  font-size: 12px;
}
.intake__feedback p {
  margin: 2px 0;
}
.intake__submit {
  justify-self: start;
  padding: 8px 16px;
  border: 0;
  border-radius: 8px;
  background: #2e9df7;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
}
.intake__success {
  margin: 14px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: #ecfdf5;
  color: #047857;
  font-size: 13px;
}
.intake__list {
  margin-top: 18px;
}
.intake__list h2 {
  font-size: 14px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
th,
td {
  padding: 7px 8px;
  border-bottom: 1px solid #e2e8f0;
  text-align: left;
}
th {
  color: #64748b;
  font-weight: 500;
}
</style>
