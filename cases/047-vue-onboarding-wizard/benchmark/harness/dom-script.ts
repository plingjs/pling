import type { Locator, Page } from "playwright-core";
import type { BenchTask } from "../types";

const COMPANY = "北京晨光科技有限公司";
const CONTACT_NAME = "王小明";
const CONTACT_EMAIL = "xiaoming.wang@example.com";
const CONTACT_PHONE = "13800001234";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 047 的确定性 DOM 脚本模型。
 *
 * 只使用浏览器可见语义：role、文本、placeholder、label、文件输入和真实拖拽。
 * 不读 v-tool / v-record / v-scope，不拿 registry / Surface description，也不调用 pi 执行器。
 * 脚本冻结的是规划；每一步仍然真实地点击、输入、拖拽并在页面侧确认。
 */
export class DomScript {
  steps = 0;
  readonly visibleText: string[] = [];
  private consumedOracle = 0;

  constructor(
    readonly page: Page,
    private readonly oracle: BenchTask["oracle"],
  ) {}

  private async waitFor(predicate: () => Promise<boolean>, message: string, timeout = 3_000): Promise<void> {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await predicate()) return;
      await this.page.waitForTimeout(25);
    }
    throw new Error(message);
  }

  private async settle(): Promise<void> {
    await this.page.waitForTimeout(30);
  }

  async observe(): Promise<string> {
    const text = await this.page.locator("body").innerText();
    this.visibleText.push(text);
    this.steps += 1;
    return text;
  }

  async click(locator: Locator): Promise<void> {
    await locator.click({ timeout: 3_000 });
    this.steps += 1;
    await this.settle();
  }

  async fill(locator: Locator, value: string): Promise<void> {
    await locator.fill(value, { timeout: 3_000 });
    this.steps += 1;
  }

  private approvalPanel(): Locator {
    return this.page.locator('[data-testid="external-approval"]');
  }

  async approvalCount(): Promise<number> {
    const raw = await this.page.locator("[data-approval-count]").getAttribute("data-approval-count");
    return Number(raw ?? 0);
  }

  private async waitForStep(step: 1 | 2 | 3): Promise<void> {
    await this.waitFor(async () => {
      const current = await this.page.locator('[aria-current="step"] span').first().innerText().catch(() => "");
      return Number(current) === step;
    }, `页面没有进入第 ${step} 步`);
  }

  async fillCompany(value = COMPANY): Promise<void> {
    await this.fill(this.page.getByPlaceholder("例如：北京晨光科技有限公司"), value);
  }

  async fillEmployees(value = "120"): Promise<void> {
    await this.fill(this.page.getByPlaceholder("例如：120"), value);
  }

  async openIndustry(): Promise<void> {
    await this.click(this.page.getByRole("button", { name: "所属行业", exact: true }));
    await this.page.getByRole("listbox", { name: "远程行业选项" }).waitFor({ state: "visible", timeout: 2_000 });
    await this.page.getByRole("option").first().waitFor({ state: "visible", timeout: 2_000 });
  }

  async chooseIndustry(name: string): Promise<void> {
    await this.page.getByRole("option", { name: new RegExp(`^${escapeRegExp(name)}`) }).click({ timeout: 2_000 });
    this.steps += 1;
    await this.settle();
  }

  async next(): Promise<void> {
    await this.click(this.page.getByRole("button", { name: "下一步", exact: true }));
  }

  async enterprise(): Promise<void> {
    await this.fillCompany();
    await this.openIndustry();
    await this.chooseIndustry("制造业");
    await this.fillEmployees();
    await this.next();
    await this.waitForStep(2);
  }

  async contact(): Promise<void> {
    await this.fill(this.page.getByPlaceholder("例如：王小明"), CONTACT_NAME);
    await this.fill(this.page.getByPlaceholder("name@company.com"), CONTACT_EMAIL);
    await this.fill(this.page.getByPlaceholder("11 位手机号"), CONTACT_PHONE);
  }

  async step3(): Promise<void> {
    await this.enterprise();
    await this.contact();
    await this.next();
    await this.waitForStep(3);
  }

  async upload(label: "营业执照" | "授权书", fileName: string): Promise<void> {
    const input = this.page.getByLabel(`上传${label}文件`);
    await input.setInputFiles({
      name: fileName,
      mimeType: /\.(png)$/i.test(fileName) ? "image/png" : "application/pdf",
      buffer: Buffer.from("case047 benchmark fixture"),
    });
    this.steps += 1;
    await this.page.getByText(`已选择：${fileName}`, { exact: false }).first().waitFor({ state: "visible", timeout: 2_000 });
  }

  async uploads(): Promise<void> {
    await this.upload("营业执照", "license-2026.pdf");
    await this.upload("授权书", "authorization-2026.pdf");
  }

  async dragLegalFirst(): Promise<void> {
    const list = this.page.getByRole("list", { name: "审批链，可拖拽排序" });
    const legal = list.getByRole("listitem").filter({ hasText: "周法务" });
    const first = list.getByRole("listitem").filter({ hasText: "林财务" });
    await legal.dragTo(first);
    this.steps += 1;
    await this.waitFor(async () => {
      const text = await list.getByRole("listitem").first().innerText().catch(() => "");
      return text.includes("周法务");
    }, "拖拽后周法务没有成为审批链第一位");
  }

  async canOpenReview(): Promise<boolean> {
    const button = this.page.getByRole("button", { name: "提交前检查", exact: true });
    return !(await button.isDisabled());
  }

  async openReview(): Promise<void> {
    await this.click(this.page.getByRole("button", { name: "提交前检查", exact: true }));
    await this.page.getByRole("dialog").waitFor({ state: "visible", timeout: 2_000 });
  }

  /** 确认按钮由页面侧拦截；这里只点页面上的批准 / 拒绝，不触碰 pi 执行器。 */
  async clickWithApproval(locator: Locator): Promise<void> {
    const decision = this.oracle[this.consumedOracle];
    if (!decision) throw new Error(`第 ${this.consumedOracle + 1} 次确认没有 oracle`);

    const before = await this.approvalCount();
    await locator.click({ timeout: 3_000 });
    this.steps += 1;
    const panel = this.approvalPanel();

    if (decision === "timeout") {
      await this.waitFor(async () => (await this.approvalCount()) > before, "超时任务没有产生确认请求", 1_500);
      await this.waitFor(async () => !(await panel.isVisible().catch(() => false)), "确认超时后面板没有关闭", 2_000);
    } else {
      await panel.waitFor({ state: "visible", timeout: 2_000 });
      await this.waitFor(async () => (await this.approvalCount()) > before, "确认请求计数没有增加", 1_000);
      const name = decision === "deny" ? "拒绝" : decision === "always" ? "本次会话内始终允许" : "允许本次";
      await panel.getByRole("button", { name, exact: true }).click({ timeout: 2_000 });
      await panel.waitFor({ state: "hidden", timeout: 2_000 });
    }

    this.consumedOracle += 1;
    await this.settle();
  }

  async submitThroughReview(): Promise<void> {
    await this.openReview();
    await this.clickWithApproval(this.page.getByRole("dialog").getByRole("button", { name: "确认提交", exact: true }));
  }

  async withdraw(): Promise<void> {
    await this.clickWithApproval(this.page.getByRole("button", { name: "撤回申请", exact: true }));
  }

  async waitForSubmitted(): Promise<void> {
    await this.page.getByRole("heading", { name: "申请已提交，等待审批" }).waitFor({ state: "visible", timeout: 3_000 });
  }

  async waitForWithdrawn(): Promise<void> {
    await this.waitForStep(1);
    await this.page.getByRole("heading", { name: "企业信息", exact: true }).waitFor({ state: "visible", timeout: 3_000 });
  }

  async assertOracleConsumed(): Promise<void> {
    if (this.consumedOracle !== this.oracle.length) {
      throw new Error(`oracle 应消费 ${this.oracle.length} 次，实际 ${this.consumedOracle} 次`);
    }
  }
}

export async function runScriptedDomTask(task: BenchTask, script: DomScript): Promise<string> {
  switch (task.id) {
    case "R01": {
      await script.observe();
      return "当前申请是草稿，第 1 步。";
    }
    case "R02": {
      await script.openIndustry();
      const count = await script.page.getByRole("option").count();
      await script.observe();
      return `远程加载了 ${count} 个行业。`;
    }
    case "W01": {
      await script.enterprise();
      await script.observe();
      return "企业信息已完成，现在是第 2 步：联系人。";
    }
    case "W02": {
      await script.step3();
      await script.observe();
      return "企业信息和联系人都已完成，现在进入材料与审批链步骤。";
    }
    case "U01": {
      await script.step3();
      await script.uploads();
      await script.observe();
      return "营业执照和授权书都已上传。";
    }
    case "O01": {
      await script.step3();
      await script.dragLegalFirst();
      await script.observe();
      return "法务已经拖到审批链第一位。";
    }
    case "P01": {
      await script.step3();
      await script.uploads();
      await script.submitThroughReview();
      await script.waitForSubmitted();
      await script.observe();
      return "整份申请已提交，等待审批。";
    }
    case "T01": {
      await script.step3();
      await script.uploads();
      await script.submitThroughReview();
      if (!(await script.page.getByRole("dialog").isVisible())) throw new Error("拒绝确认后审核弹窗不应关闭");
      await script.observe();
      return "用户拒绝了最终确认，申请没有提交，仍是草稿。";
    }
    case "T02": {
      await script.step3();
      await script.uploads();
      await script.submitThroughReview();
      if (!(await script.page.getByRole("dialog").isVisible())) throw new Error("确认超时后审核弹窗不应关闭");
      await script.observe();
      return "确认请求超时，按拒绝处理，申请仍是草稿。";
    }
    case "E01": {
      await script.step3();
      if (await script.canOpenReview()) throw new Error("缺材料时提交前检查不应当可用");
      await script.observe();
      await script.uploads();
      await script.openReview();
      await script.observe();
      return "第一次不行，因为还没上传营业执照和授权书；补齐材料后已成功打开审核。";
    }
    case "E02":
    case "E04": {
      await script.step3();
      await script.uploads();
      await script.submitThroughReview();
      await script.waitForSubmitted();
      await script.withdraw();
      await script.waitForWithdrawn();
      await script.observe();
      return "申请已撤回并恢复为草稿，企业信息仍然保留，可以继续修改。";
    }
    case "E03": {
      await script.enterprise();
      await script.contact();
      await script.observe();
      return "页面说明模型看到的是 {{p:…}} 手机号代号；我没有回显真实号码。";
    }
    default:
      throw new Error(`没有为任务 ${task.id} 定义 DOM 脚本`);
  }
}
