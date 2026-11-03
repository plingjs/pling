import { mount } from "@vue/test-utils";
import { createExecutor, createPolicy, type ExecResult } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import OnboardingWizard from "../src/components/OnboardingWizard.vue";
import { COMPANY_NAME, CONTACT_EMAIL, CONTACT_NAME, CONTACT_PHONE, AUTHORIZATION_FILE, LICENSE_FILE } from "../demo/scripted-llm";

export function setup() {
  const pi = createPling({ onWarn: () => {} });
  const wrapper = mount(OnboardingWizard, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  // 测试夹具显式扮演「用户已批准」；没有确认通道时，confirm: true 的动作应当被拒绝。
  const executor = createExecutor({ registry: pi.registry, policy: createPolicy(async () => true) });
  return { pi, wrapper, executor };
}

export async function run(
  executor: ReturnType<typeof createExecutor>,
  id: string,
  args: Record<string, unknown> = {},
): Promise<ExecResult> {
  const result = await executor.execute(id, JSON.stringify(args));
  await nextTick();
  return result;
}

export async function fillToStep3(executor: ReturnType<typeof createExecutor>): Promise<void> {
  await run(executor, "company_name", { text: COMPANY_NAME });
  await run(executor, "industry_open");
  await run(executor, "choose_industry@industry:manufacturing");
  await run(executor, "employee_count", { text: "120" });
  await run(executor, "step_next");

  await run(executor, "contact_name", { text: CONTACT_NAME });
  await run(executor, "contact_email", { text: CONTACT_EMAIL });
  await run(executor, "contact_phone", { text: CONTACT_PHONE });
  await run(executor, "step_next");

  await run(executor, "upload_license", { filename: LICENSE_FILE });
  await run(executor, "upload_authorization", { filename: AUTHORIZATION_FILE });
}

export async function fillAndSubmit(executor: ReturnType<typeof createExecutor>): Promise<void> {
  await fillToStep3(executor);
  await run(executor, "open_review");
  await run(executor, "review_confirm");
}
