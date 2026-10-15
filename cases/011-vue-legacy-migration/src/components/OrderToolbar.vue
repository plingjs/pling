<script setup lang="ts">
import { storeToRefs } from "pinia";
import { STATUS_OPTIONS } from "../data/orders";
import { useOrderStore } from "../stores/orderStore";
import PEButton from "./ui/PEButton.vue";
import PEInput from "./ui/PEInput.vue";
import PESelect from "./ui/PESelect.vue";

const order = useOrderStore();
const { query, status, ascending } = storeToRefs(order);
</script>

<template>
  <div class="toolbar">
    <!--
      迁移点 ①：输入框。
      两条声明合成一个元素 —— `fill` 只管输入，`press` 才提交，二者对应人真实的两步操作。
      这里**没有**写 target：`v-tool` 落在 `<PEInput>` 的根元素 `<label>` 上，
      框架自动往下找到内层唯一的 `<input>`（fidelity = auto），所以组件库一行不用改。
    -->
    <PEInput
      v-model="query"
      placeholder="订单号 / 客户"
      v-tool="[
        { id: 'search_query', action: 'fill', desc: '输入要搜索的订单号或客户关键词' },
        { id: 'search_enter', action: 'press', key: 'Enter', desc: '按回车执行搜索' },
      ]"
      @enter="order.submitSearch()"
    />
    <PEButton
      variant="primary"
      v-tool="{ id: 'search_submit', desc: '执行搜索（提交输入的关键词）' }"
      @click="order.submitSearch()"
    >
      搜索
    </PEButton>
    <!--
      迁移点 ②：自研下拉（没有原生 <select>）。
      「展开 → 选一项」是多步交互，框架无法自动完成，所以这里必须写 `run` 注入到 store。
      这是本次迁移里唯一需要动脑的地方 —— 其余控件都是纯机械加一行声明。
    -->
    <PESelect
      :model-value="status"
      :options="STATUS_OPTIONS"
      v-tool="{
        id: 'set_status',
        action: 'select',
        desc: '按状态筛选订单（all=全部 / pending=待审批 / approved=已通过 / rejected=已驳回）',
        run: (value) => order.setStatus(String(value ?? '')),
      }"
      @update:model-value="order.setStatus"
    />
    <PEButton v-tool="{ id: 'toggle_sort', desc: '切换按金额排序（升序 ↔ 降序）' }" @click="order.toggleSort()">
      {{ ascending ? "金额 ↑ 升序" : "金额 ↓ 降序" }}
    </PEButton>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
</style>
