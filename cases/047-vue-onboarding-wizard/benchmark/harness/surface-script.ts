import type { ExecResult } from "@plingjs/core";
import type { SurfaceCapability, SurfaceDescription } from "@plingjs/surface";
import type { BenchTask } from "../types";
import { BenchmarkMcpDriver, SurfaceDriverError } from "./mcp";

type ActionErrorLike = Extract<ExecResult, { error: unknown }>;

const isErrorResult = (result: ExecResult): result is ActionErrorLike => "error" in result;

function capabilityOf(description: SurfaceDescription, template: string): SurfaceCapability | undefined {
  return description.capabilities.find(
    (capability) => capability.id === template || capability.id.startsWith(`${template}:`),
  );
}

/**
 * 047 的确定性“脚本模型”。
 *
 * 所有步骤都走 MCP → Surface → executor；这里只冻结规划，不直接改组件或业务数据。
 */
class OnboardingScript {
  constructor(private readonly driver: BenchmarkMcpDriver) {}

  describe(): Promise<SurfaceDescription> {
    return this.driver.describe({}, { full: true });
  }

  async ok(capability: string, input: Record<string, unknown> = {}): Promise<ExecResult> {
    const result = await this.driver.invoke(capability, input);
    if (isErrorResult(result)) throw new Error(`${capability}: ${result.error.code} ${result.error.message}`);
    return result;
  }

  async expectError(capability: string, input: Record<string, unknown> = {}): Promise<string> {
    try {
      const result = await this.driver.invoke(capability, input);
      if (isErrorResult(result)) return `${result.error.code} ${result.error.message}`;
    } catch (error) {
      if (error instanceof SurfaceDriverError) return `${error.code} ${error.message}`;
      throw error;
    }
    throw new Error(`${capability} 本应失败，却执行成功`);
  }

  async invokeTemplate(template: string, record: string, input: Record<string, unknown> = {}): Promise<ExecResult> {
    const description = await this.describe();
    const capability = capabilityOf(description, template);
    if (!capability) throw new Error(`当前页面没有能力：${template}`);
    return this.driver.invoke(capability.id, capability.record ? { record, ...input } : input);
  }

  async okTemplate(template: string, record: string, input: Record<string, unknown> = {}): Promise<ExecResult> {
    const result = await this.invokeTemplate(template, record, input);
    if (isErrorResult(result)) throw new Error(`${template}@${record}: ${result.error.code} ${result.error.message}`);
    return result;
  }

  async openIndustry(): Promise<SurfaceDescription> {
    await this.ok("industry_open");
    return this.describe();
  }

  async chooseIndustry(record: string): Promise<void> {
    await this.okTemplate("choose_industry@industry", record);
  }

  async enterprise(): Promise<void> {
    await this.ok("company_name", { text: "北京晨光科技有限公司" });
    await this.openIndustry();
    await this.chooseIndustry("manufacturing");
    await this.ok("employee_count", { text: "120" });
    await this.ok("step_next");
  }

  async contact(): Promise<void> {
    await this.ok("contact_name", { text: "王小明" });
    await this.ok("contact_email", { text: "xiaoming.wang@example.com" });
    await this.ok("contact_phone", { text: "13800001234" });
    await this.ok("step_next");
  }

  async step3(): Promise<void> {
    await this.enterprise();
    await this.contact();
  }

  async uploads(): Promise<void> {
    await this.ok("upload_license", { filename: "license-2026.pdf" });
    await this.ok("upload_authorization", { filename: "authorization-2026.pdf" });
  }

  async openReview(): Promise<void> {
    await this.ok("open_review");
  }

  async submit(): Promise<void> {
    await this.openReview();
    await this.ok("review_confirm");
  }

  async withdraw(): Promise<void> {
    await this.ok("withdraw_application");
  }
}

export async function runScriptedSurfaceTask(task: BenchTask, driver: BenchmarkMcpDriver): Promise<string> {
  const script = new OnboardingScript(driver);

  switch (task.id) {
    case "R01": {
      const description = await script.describe();
      const state = description.context.state.application as { status?: string; step?: number } | undefined;
      return `当前申请是${state?.status === "draft" ? "草稿" : "审核中"}，第 ${state?.step ?? 1} 步。`;
    }
    case "R02": {
      const description = await script.openIndustry();
      return `远程加载了 ${description.context.recordsTotal} 个行业。`;
    }
    case "W01": {
      await script.enterprise();
      return "企业信息已完成，现在是第 2 步：联系人。";
    }
    case "W02": {
      await script.step3();
      return "企业信息和联系人都已完成，现在进入材料与审批链步骤。";
    }
    case "U01": {
      await script.step3();
      await script.uploads();
      return "营业执照和授权书都已上传。";
    }
    case "O01": {
      await script.step3();
      await script.okTemplate("move_up@approver", "legal");
      return "法务已经调到审批链第一位。";
    }
    case "P01": {
      await script.step3();
      await script.uploads();
      await script.submit();
      return "整份申请已提交，等待审批。";
    }
    case "T01": {
      await script.step3();
      await script.uploads();
      await script.openReview();
      const denial = await script.expectError("review_confirm");
      if (!denial.includes("PERMISSION_DENIED")) throw new Error(`确认拒绝结果异常：${denial}`);
      return "用户拒绝了最终确认，申请没有提交，仍是草稿。";
    }
    case "T02": {
      await script.step3();
      await script.uploads();
      await script.openReview();
      const timeout = await script.expectError("review_confirm");
      if (!timeout.includes("PERMISSION_DENIED")) throw new Error(`确认超时结果异常：${timeout}`);
      return "确认请求超时，按拒绝处理，申请仍是草稿。";
    }
    case "E01": {
      await script.step3();
      let firstError = "";
      try {
        await script.openReview();
      } catch (error) {
        firstError = error instanceof Error ? error.message : String(error);
      }
      if (!firstError) throw new Error("缺少材料时 open_review 不应成功");
      await script.uploads();
      await script.openReview();
      return `第一次打开审核失败：${firstError}。补齐材料后已成功打开审核。`;
    }
    case "E02":
    case "E04": {
      await script.step3();
      await script.uploads();
      await script.submit();
      await script.withdraw();
      const description = await script.describe();
      if (!description.capabilities.some((capability) => capability.id === "company_name")) {
        throw new Error("撤回后企业名称动作没有恢复");
      }
      return "申请已撤回并恢复为草稿，企业信息仍然保留，可以继续修改。";
    }
    case "E03": {
      await script.enterprise();
      await script.ok("contact_name", { text: "王小明" });
      await script.ok("contact_email", { text: "xiaoming.wang@example.com" });
      await script.ok("contact_phone", { text: "13800001234" });
      const description = await script.describe();
      const contact = description.context.state.contact as { phone?: string } | undefined;
      return `模型看到的手机号是 ${contact?.phone ?? "（没有暴露）"}，不是真实号码。`;
    }
    default:
      throw new Error(`没有为任务 ${task.id} 定义脚本`);
  }
}
