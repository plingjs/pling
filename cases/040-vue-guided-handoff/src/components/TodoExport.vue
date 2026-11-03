<script setup lang="ts">
/**
 * 导出面板 —— S5 人工接力的载体。
 *
 * 这里刻意**不**给验证码输入框注册 `v-tool`：它只属于人。
 * agent 能看到的动作只有「确认导出」，而这个动作声明了 handoff ——
 * 调用它时框架会停下来请用户亲自输入验证码并点击按钮，而不是替用户猜。
 */
import { useTodos, EXPORT_CODE } from "../composables/todos";

const todos = useTodos();
const { exportOpen, captcha, exportError } = todos;
</script>

<template>
  <div
    v-if="exportOpen"
    class="export"
    v-scope="{
      id: 'export_dialog',
      label: '导出待办弹窗',
      role: 'dialog',
      parent: 'todo_app',
      description: '导出前需要本人输入图形验证码',
    }"
  >
    <section class="export__card" role="dialog" aria-modal="true" aria-label="导出待办">
      <h2>导出待办</h2>
      <p class="export__lead">为了确认是本人操作，请输入下面的验证码：</p>
      <p class="export__code">{{ EXPORT_CODE }}</p>
      <input
        v-model="captcha"
        class="export__input"
          v-guide-target="'export_captcha'"
        placeholder="请输入验证码"
        autocomplete="off"
        @keyup.enter="todos.confirmExport()"
      />
      <p v-if="exportError" class="export__error">{{ exportError }}</p>
      <div class="export__actions">
        <button
          type="button"
          class="export__cancel"
          @click="todos.closeExport()"
          v-tool="{ id: 'export_cancel', desc: '取消导出并关闭面板' }"
        >
          取消
        </button>
        <button
          type="button"
          class="export__submit"
          @click="todos.confirmExport()"
          v-tool="{
            id: 'export_submit',
            desc: '确认导出全部待办（需要本人输入图形验证码）',
            kind: 'write',
            handoff: {
              reason: '请本人完成验证码确认（两步）',
              steps: [
                { text: '在输入框里填写下方图形验证码', highlight: 'export_captcha' },
                { text: '点击「确认导出」生成导出结果', highlight: 'export_submit' },
              ],
              expect: {
                desc: '导出结果已经生成',
                check: () => todos.exported.value !== null,
                timeout: 3000,
              },
            },
          }"
        >
          确认导出
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.export {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(15 23 42 / 42%);
}
.export__card {
  width: min(380px, 100%);
  padding: 18px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(15 23 42 / 24%);
}
.export__card h2 {
  margin: 0 0 8px;
  font-size: 16px;
}
.export__lead {
  margin: 0 0 6px;
  color: #475569;
  font-size: 13px;
}
.export__code {
  margin: 0 0 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #0f172a;
  font-family: ui-monospace, monospace;
  font-size: 20px;
  letter-spacing: 0.24em;
  text-align: center;
}
.export__input {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 14px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.export__error {
  margin: 6px 0 0;
  color: #b91c1c;
  font-size: 12px;
}
.export__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.export__actions button {
  padding: 6px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #334155;
  font-size: 13px;
  cursor: pointer;
}
.export__submit {
  border-color: #2563eb;
  background: #2563eb;
  color: #fff;
}
</style>
