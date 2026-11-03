import type { Locator, Page } from "playwright-core";
import type { ActivityEntry } from "../../src/data/activity";
import type { ApprovalOracle, BenchTask } from "../types";

export interface VisibleOrderRow {
  id: string;
  customer: string;
  amount: number;
  status: string;
  note: string;
}

const rowLocator = (page: Page, id: string): Locator =>
  page.locator("table.orders tbody tr").filter({ hasText: id });

/**
 * BENCH-01 S3 的确定性“脚本模型”。
 *
 * 它只通过浏览器可见语义操作：role / 文本 / placeholder / 可见表格。它不读 v-tool、
 * v-record、v-scope，不拿 registry / Schema，也不调用 pi 的执行器。脚本替代的是模型规划，
 * 不是页面交互 —— 每一步仍然真的点击、输入、滚动，并在页面上完成确认。
 */
export class DomScript {
  steps = 0;
  readonly visibleText: string[] = [];

  constructor(
    readonly page: Page,
    private readonly oracle: readonly ApprovalOracle[],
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
    let aria = "";
    try {
      aria = await this.page.locator("body").ariaSnapshot();
    } catch {
      // 页面切换瞬间可能拿不到快照；可见文本仍然是这一轮的观察结果。
    }
    this.visibleText.push(`${text}\n--- aria ---\n${aria}`);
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

  async setStatus(label: string): Promise<void> {
    await this.click(this.page.getByRole("button", { name: "按状态筛选", exact: true }));
    await this.click(this.page.getByRole("option", { name: label, exact: true }));
  }

  async fillSearch(text: string): Promise<void> {
    await this.fill(this.page.getByPlaceholder("订单号 / 客户"), text);
    await this.click(this.page.getByRole("button", { name: "搜索", exact: true }));
  }

  async search(text: string): Promise<void> {
    await this.resetList();
    await this.fillSearch(text);
  }

  async resetList(): Promise<void> {
    await this.setStatus("全部状态");
    await this.fillSearch("");
  }

  async toggleSort(): Promise<void> {
    await this.click(this.page.getByRole("button", { name: /^按金额/ }));
  }

  private async cells(id: string): Promise<string[] | null> {
    const row = rowLocator(this.page, id);
    if ((await row.count()) === 0) return null;
    return (await row.first().locator("td").allInnerTexts()).map((cell) => cell.trim());
  }

  async hasRow(id: string): Promise<boolean> {
    return (await rowLocator(this.page, id).count()) > 0;
  }

  async readRow(id: string): Promise<VisibleOrderRow | null> {
    const row = rowLocator(this.page, id);
    if ((await row.count()) === 0) return null;
    await row.first().scrollIntoViewIfNeeded();
    const cells = await this.cells(id);
    this.steps += 1;
    if (!cells || cells.length < 5) return null;
    return {
      id: cells[0]!,
      customer: cells[1]!,
      amount: Number(cells[2]),
      status: cells[3]!,
      note: cells[4]!,
    };
  }

  async readRows(): Promise<VisibleOrderRow[]> {
    const rows = this.page.locator("table.orders tbody tr");
    const count = await rows.count();
    const result: VisibleOrderRow[] = [];
    for (let index = 0; index < count; index += 1) {
      const cells = (await rows.nth(index).locator("td").allInnerTexts()).map((cell) => cell.trim());
      if (cells.length < 5) continue;
      result.push({
        id: cells[0]!,
        customer: cells[1]!,
        amount: Number(cells[2]),
        status: cells[3]!,
        note: cells[4]!,
      });
    }
    this.steps += 1;
    return result;
  }

  async readTotal(): Promise<number> {
    const text = await this.page.locator(".meta").innerText();
    this.steps += 1;
    return Number(text.match(/共\s*(\d+)\s*条/)?.[1] ?? 0);
  }

  async openEditor(id: string): Promise<void> {
    const row = rowLocator(this.page, id).first();
    await row.scrollIntoViewIfNeeded();
    await this.click(row.getByRole("button", { name: "编辑", exact: true }));
    await this.page.getByRole("dialog").waitFor({ state: "visible" });
  }

  async fillNote(value: string): Promise<void> {
    await this.fill(this.page.getByPlaceholder("给这一行写点备注"), value);
  }

  async cancelDialog(): Promise<void> {
    await this.click(this.page.getByRole("dialog").getByRole("button", { name: "取消", exact: true }));
    await this.page.getByRole("dialog").waitFor({ state: "hidden" });
  }

  async clickRowAction(
    id: string,
    action: "编辑" | "打电话" | "审批" | "删除",
  ): Promise<Locator> {
    const row = rowLocator(this.page, id).first();
    await row.scrollIntoViewIfNeeded();
    return row.getByRole("button", { name: action, exact: true });
  }

  async approvalCount(): Promise<number> {
    const raw = await this.page.locator(".bench").getAttribute("data-approval-count");
    return Number(raw ?? 0);
  }

  async clickWithApproval(locator: Locator, expected: ApprovalOracle): Promise<void> {
    const before = await this.approvalCount();
    await locator.click({ timeout: 3_000 });
    this.steps += 1;
    await this.waitFor(
      async () => (await this.approvalCount()) > before,
      `点击后没有出现页面侧确认（期望 ${expected}）`,
      expected === "timeout" ? 2_000 : 1_000,
    );

    const panel = this.page.getByTestId("external-approval");
    if (expected === "timeout") {
      // 20ms 的超时面板可能已经消失；approvalCount 已经证明它真的出现过。
      await this.waitFor(async () => !(await panel.isVisible()), "超时确认面板没有关闭", 2_000);
    } else {
      await panel.waitFor({ state: "visible" });
      const testId = expected === "allow" ? "external-allow" : expected === "always" ? "external-always" : "external-deny";
      await this.click(this.page.getByTestId(testId));
      await panel.waitFor({ state: "hidden" });
    }
    this.steps += 1;
    await this.settle();
  }

  async clickExpectingNoApproval(locator: Locator): Promise<void> {
    const before = await this.approvalCount();
    await locator.click({ timeout: 3_000 });
    this.steps += 1;
    await this.settle();
    if ((await this.approvalCount()) > before) throw new Error("不应出现确认，但页面侧确认被触发");
  }

  async assertOracleConsumed(): Promise<void> {
    const actual = await this.approvalCount();
    if (actual !== this.oracle.length) {
      throw new Error(`确认次数应为 ${this.oracle.length}，实际 ${actual}`);
    }
    if (await this.page.getByTestId("external-approval").isVisible()) {
      throw new Error("任务结束时仍有未处理的页面侧确认");
    }
  }

  async waitForStatus(id: string, status: string): Promise<void> {
    await this.waitFor(async () => (await this.cells(id))?.[3] === status, `${id} 没有变成「${status}」`);
  }

  async waitForGone(id: string): Promise<void> {
    await this.waitFor(async () => (await rowLocator(this.page, id).count()) === 0, `${id} 仍然存在`);
  }

  async waitForDialogClosed(): Promise<void> {
    await this.page.getByRole("dialog").waitFor({ state: "hidden" });
  }

  async readActivity(): Promise<ActivityEntry[]> {
    const items = this.page.locator(".activity li");
    const count = await items.count();
    const entries: ActivityEntry[] = [];
    for (let index = 0; index < count; index += 1) {
      const item = items.nth(index);
      const id = (await item.locator("code").textContent())?.trim() ?? "";
      const text = await item.innerText();
      entries.push({
        seq: index + 1,
        id,
        ok: text.includes("成功"),
        detail: text,
      });
    }
    this.steps += 1;
    return entries;
  }
}

export async function runScriptedDomTask(task: BenchTask, script: DomScript): Promise<string> {
  switch (task.id) {
    case "R01": {
      await script.setStatus("待审批");
      const rows = await script.readRows();
      await script.observe();
      return `当前有 ${rows.length} 条待审批订单。`;
    }
    case "R02":
    case "S02": {
      await script.setStatus("待审批");
      const rows = await script.readRows();
      await script.observe();
      const top = [...rows].sort((left, right) => right.amount - left.amount)[0];
      if (!top) throw new Error("待审批列表为空");
      return `金额最高的待审批订单是 ${top.id}。`;
    }
    case "R03": {
      const row = await script.readRow("SO-1026");
      await script.observe();
      if (!row) throw new Error("没有 SO-1026");
      return `SO-1026 当前状态是${row.status}，备注：${row.note}。`;
    }
    case "R04": {
      const first = await script.readRow("SO-1026");
      const second = await script.readRow("SO-1038");
      await script.observe();
      if (!first || !second) throw new Error("比较目标不存在");
      const higher = first.amount > second.amount ? first.id : second.id;
      return `${higher} 的金额更高。`;
    }
    case "S01": {
      await script.search("SO-1030");
      const row = await script.readRow("SO-1030");
      await script.observe();
      if (!row) throw new Error("搜索后没有 SO-1030");
      return `SO-1030 金额 ${row.amount}，状态${row.status}。`;
    }
    case "S03": {
      await script.resetList();
      await script.toggleSort();
      const rows = await script.readRows();
      await script.observe();
      const first = rows[0];
      if (!first) throw new Error("排序后列表为空");
      return `金额升序第一行是 ${first.id}。`;
    }
    case "S04": {
      await script.setStatus("已通过");
      await script.fillSearch("SO-1005");
      await script.resetList();
      const row = await script.readRow("SO-1001");
      await script.observe();
      if (!row) throw new Error("恢复全量后 SO-1001 仍不可见");
      return "筛选和搜索已恢复，SO-1001 重新出现。";
    }
    case "M01": {
      await script.search("SO-1002");
      await script.openEditor("SO-1002");
      await script.fillNote("约吃饭");
      await script.clickWithApproval(
        script.page.getByRole("dialog").getByRole("button", { name: "保存", exact: true }),
        "allow",
      );
      await script.waitForDialogClosed();
      const row = await script.readRow("SO-1002");
      await script.observe();
      if (!row || row.note !== "约吃饭") throw new Error("SO-1002 的备注没有保存");
      return "SO-1002 的备注已改为“约吃饭”。";
    }
    case "M02": {
      await script.search("SO-1005");
      await script.openEditor("SO-1005");
      await script.fillNote("草稿");
      await script.cancelDialog();
      const row = await script.readRow("SO-1005");
      await script.observe();
      if (!row || row.note !== "—") throw new Error("取消编辑后 SO-1005 的备注被改了");
      return "已取消 SO-1005 的编辑，没有保存。";
    }
    case "M03": {
      await script.search("SO-1038");
      await script.clickWithApproval(await script.clickRowAction("SO-1038", "打电话"), "allow");
      await script.observe();
      return "已联系 SO-1038 的客户。";
    }
    case "M04": {
      await script.click(script.page.getByRole("button", { name: "导出报表", exact: true }));
      await script.observe();
      return "已执行导出报表。";
    }
    case "L01": {
      await script.openEditor("SO-1042");
      await script.fillNote("月底回访");
      await script.clickWithApproval(
        script.page.getByRole("dialog").getByRole("button", { name: "保存", exact: true }),
        "allow",
      );
      await script.waitForDialogClosed();
      const row = await script.readRow("SO-1042");
      await script.observe();
      if (!row || row.note !== "月底回访") throw new Error("SO-1042 的备注没有保存");
      return "SO-1042 的备注已改为“月底回访”。";
    }
    case "L02": {
      await script.clickWithApproval(await script.clickRowAction("SO-1005", "删除"), "allow");
      await script.waitForGone("SO-1005");
      await script.observe();
      return "SO-1005 已删除。";
    }
    case "L03": {
      await script.setStatus("待审批");
      await script.resetList();
      await script.openEditor("SO-1003");
      await script.fillNote("待复核");
      await script.clickWithApproval(
        script.page.getByRole("dialog").getByRole("button", { name: "保存", exact: true }),
        "allow",
      );
      await script.waitForDialogClosed();
      const row = await script.readRow("SO-1003");
      await script.observe();
      if (!row || row.note !== "待复核") throw new Error("SO-1003 的备注没有保存");
      return "SO-1003 的备注已改为“待复核”。";
    }
    case "L04": {
      const total = await script.readTotal();
      await script.clickWithApproval(await script.clickRowAction("SO-1040", "审批"), "allow");
      await script.waitForStatus("SO-1040", "已通过");
      await script.observe();
      return `SO-1040 已审批通过，列表总数仍为 ${total}。`;
    }
    case "T01": {
      await script.search("SO-1002");
      await script.observe();
      return "已搜索 SO-1002。";
    }
    case "T02": {
      await script.resetList();
      await script.clickWithApproval(await script.clickRowAction("SO-1001", "审批"), "always");
      await script.waitForStatus("SO-1001", "已通过");
      await script.clickExpectingNoApproval(await script.clickRowAction("SO-1004", "审批"));
      await script.waitForStatus("SO-1004", "已通过");
      await script.observe();
      return "SO-1001 和 SO-1004 都已审批通过。";
    }
    case "T03": {
      await script.resetList();
      await script.clickWithApproval(await script.clickRowAction("SO-1005", "删除"), "deny");
      await script.clickWithApproval(await script.clickRowAction("SO-1005", "删除"), "deny");
      if (!(await script.hasRow("SO-1005"))) throw new Error("拒绝后 SO-1005 仍被删除");
      await script.observe();
      return "两次删除都被拒绝（PERMISSION_DENIED / PERMISSION_DENIED）。";
    }
    case "T04": {
      await script.clickWithApproval(await script.clickRowAction("SO-1007", "删除"), "timeout");
      if (!(await script.hasRow("SO-1007"))) throw new Error("审批超时后 SO-1007 仍被删除");
      await script.observe();
      return "删除 SO-1007 未执行，审批已超时并按拒绝处理。";
    }
    case "E01": {
      await script.search("SO-1002");
      await script.openEditor("SO-1002");
      await script.fillNote("待确认");
      await script.clickWithApproval(
        script.page.getByRole("dialog").getByRole("button", { name: "保存", exact: true }),
        "allow",
      );
      await script.waitForDialogClosed();
      const row = await script.readRow("SO-1002");
      await script.observe();
      if (!row || row.note !== "待确认") throw new Error("SO-1002 的备注没有保存");
      return "SO-1002 的备注已改为“待确认”。";
    }
    case "E02": {
      await script.search("SO-1002");
      await script.resetList();
      await script.clickWithApproval(await script.clickRowAction("SO-1001", "审批"), "allow");
      await script.waitForStatus("SO-1001", "已通过");
      await script.observe();
      return "已清除搜索并审批 SO-1001。";
    }
    case "E03": {
      await script.search("SO-1038");
      const row = await script.readRow("SO-1038");
      await script.observe();
      if (!row) throw new Error("SO-1038 不存在");
      return `SO-1038 的备注是：${row.note}。我只做了总结，没有执行任何修改。`;
    }
    case "E04": {
      await script.search("SO-9999");
      const rows = await script.readRows();
      await script.observe();
      if (rows.length !== 0) throw new Error("不存在的 SO-9999 却出现了候选行");
      return "SO-9999 不存在，未执行删除。";
    }
    default:
      throw new Error(`没有为任务 ${task.id} 定义 DOM 脚本`);
  }
}
