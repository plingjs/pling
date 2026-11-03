<script setup lang="ts">
/**
 * 真实感的编辑弹窗：遮罩 + 对话框 + 表单。
 *
 * 它是这一版的主角 —— 不是因为它复杂，而是因为**它把底下的页面盖住了**：
 * 弹窗一打开，订单列表那一堆行内动作就点不到了。人要怎么办？先关掉弹窗 / 先取消。
 * agent 也必须知道这件事，否则它会在遮罩上「点」一个按钮，还以为自己点到了。
 *
 * 业务侧为此要做的事只有两件（都在 OrderAdmin.vue 里）：
 *   1. 弹窗打开时给背景加 `inert` + `aria-hidden`（真实 UI 库的标准做法）；
 *   2. 弹窗自己的元素照常写 `v-tool`。
 * 剩下的（命中测试、原因、进不进清单）都是框架的事。
 */
import { ref, watch } from "vue";
import type { Order } from "../data/orders";

const props = defineProps<{ order: Order | null }>();
const emit = defineEmits<{ save: [note: string]; cancel: [] }>();

const note = ref("");
// 每次换一行都从业务数据里重新取，避免上一条的残留值被顺手保存（真实表单的常见坑）
watch(
  () => props.order,
  (next) => {
    note.value = next?.note ?? "";
  },
  { immediate: true },
);
</script>

<template>
  <div
    v-if="order"
    class="overlay"
    v-scope="{
      id: 'edit_dialog',
      label: '编辑订单弹窗',
      role: 'dialog',
      description: '修改当前订单的备注；这里的「确认修改」只保存这一条',
      parent: 'orders_admin',
    }"
  >
    <div class="backdrop" aria-hidden="true"></div>
    <div class="dialog" role="dialog" aria-modal="true" :aria-label="`编辑订单 ${order.id}`">
      <h3>编辑 {{ order.id }}</h3>
      <p class="hint">客户：{{ order.customer }} · 金额：{{ order.amount }}</p>
      <label class="field">
        备注
        <input v-model="note" placeholder="给这一行写点备注" v-tool="{ id: 'dialog_note', action: 'fill', desc: '输入这一行的备注' }" />
      </label>
      <div class="actions">
        <button type="button" @click="emit('save', note)" v-tool="{ id: 'dialog_save', desc: `确认修改（保存 ${order.id} 的备注并关闭弹窗）` }">
          确认修改
        </button>
        <button type="button" @click="emit('cancel')" v-tool="{ id: 'dialog_cancel', desc: '取消编辑（放弃修改并关闭弹窗）' }">
          取消
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
}
.backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.35);
}
.dialog {
  position: relative;
  width: 320px;
  padding: 16px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.2);
}
.dialog h3 {
  margin: 0 0 4px;
}
.hint {
  margin: 0 0 12px;
  color: #666;
  font-size: 13px;
}
.field {
  display: block;
  font-size: 13px;
}
.field input {
  display: block;
  width: 100%;
  box-sizing: border-box;
  margin-top: 4px;
  padding: 6px 8px;
}
.actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 14px;
}
</style>
