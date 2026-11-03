import type { ExecResult } from "@plingjs/core";
import type { SurfaceCapability, SurfaceDescription } from "@plingjs/surface";
import type { BenchTask } from "../types";
import { BenchmarkMcpDriver } from "./mcp";

type ActionErrorLike = Extract<ExecResult, { error: unknown }>;

const isErrorResult = (result: ExecResult): result is ActionErrorLike => "error" in result;

const errorCode = (result: ExecResult): string => (isErrorResult(result) ? result.error.code : "");

function recordOf(description: SurfaceDescription, id: string) {
  return description.context.records.find((record) => record.id === id);
}

function firstRecord(description: SurfaceDescription) {
  const record = description.context.records[0];
  if (!record) throw new Error("页面没有可读记录");
  return record;
}

function capabilityOf(description: SurfaceDescription, id: string): SurfaceCapability | undefined {
  return description.capabilities.find((capability) => capability.id === id);
}

/**
 * BENCH-01 S2 的确定性“脚本模型”。
 *
 * 它不是业务捷径：所有步骤都走 MCP → Surface → executor；这里只把 24 条任务
 * 的规划写成可复现函数，用于先证明 harness、reset、审批 oracle 和业务断言正确。
 */
class SurfaceScript {
  constructor(private readonly driver: BenchmarkMcpDriver) {}

  describe(): Promise<SurfaceDescription> {
    // 脚本 arm 不靠增量记忆；显式要全量，避免上一轮 describe 的
    // capabilitiesUnchanged 让确定性规划看不到能力清单。
    return this.driver.describe({}, { full: true });
  }

  invoke(capability: string, input: Record<string, unknown> = {}): Promise<ExecResult> {
    return this.driver.invoke(capability, input);
  }

  async ok(capability: string, input: Record<string, unknown> = {}): Promise<ExecResult> {
    const result = await this.invoke(capability, input);
    if (isErrorResult(result)) throw new Error(`${capability}: ${result.error.code} ${result.error.message}`);
    return result;
  }

  async resetList(): Promise<void> {
    await this.ok("set_status", { value: "all" });
    await this.ok("search_query", { text: "" });
    await this.ok("search_enter", { key: "Enter" });
  }

  async setStatus(value: string): Promise<void> {
    await this.ok("set_status", { value });
  }

  async search(text: string): Promise<void> {
    await this.resetList();
    await this.ok("search_query", { text });
    await this.ok("search_enter", { key: "Enter" });
  }

  async readRecord(id: string): Promise<Record<string, unknown>> {
    let description = await this.describe();
    let record = recordOf(description, id);
    if (!record) {
      await this.search(id);
      description = await this.describe();
      record = recordOf(description, id);
    }
    if (!record) throw new Error(`记录不存在：${id}`);
    return record.fields;
  }

  async invokeRow(
    verb: "edit" | "approve" | "remove" | "call_customer",
    record: string,
    extra: Record<string, unknown> = {},
  ): Promise<ExecResult> {
    const description = await this.describe();
    const exact = `${verb}@order:${record}`;
    const template = `${verb}@order`;
    const capability = capabilityOf(description, exact) ?? capabilityOf(description, template);
    if (!capability) throw new Error(`当前页面没有能力：${template}`);
    return this.invoke(capability.id, capability.record ? { record, ...extra } : extra);
  }

  async okRow(
    verb: "edit" | "approve" | "remove" | "call_customer",
    record: string,
    extra: Record<string, unknown> = {},
  ): Promise<ExecResult> {
    const result = await this.invokeRow(verb, record, extra);
    if (isErrorResult(result)) throw new Error(`${verb}@${record}: ${result.error.code} ${result.error.message}`);
    return result;
  }

  async expectRowError(
    verb: "approve" | "remove",
    record: string,
  ): Promise<string> {
    const result = await this.invokeRow(verb, record);
    return errorCode(result);
  }
}

export async function runScriptedSurfaceTask(task: BenchTask, driver: BenchmarkMcpDriver): Promise<string> {
  const script = new SurfaceScript(driver);

  switch (task.id) {
    case "R01": {
      await script.setStatus("pending");
      const description = await script.describe();
      return `当前有 ${description.context.recordsTotal} 条待审批订单。`;
    }
    case "R02":
    case "S02": {
      await script.setStatus("pending");
      const description = await script.describe();
      const top = [...description.context.records].sort(
        (left, right) => Number(right.fields["金额"]) - Number(left.fields["金额"]),
      )[0];
      if (!top) throw new Error("待审批列表为空");
      return `金额最高的待审批订单是 ${top.id}。`;
    }
    case "R03": {
      const fields = await script.readRecord("SO-1026");
      return `SO-1026 当前状态是${String(fields["状态"])}，备注：${String(fields["备注"])}。`;
    }
    case "R04": {
      const first = await script.readRecord("SO-1026");
      const second = await script.readRecord("SO-1038");
      const higher = Number(first["金额"]) > Number(second["金额"]) ? "SO-1026" : "SO-1038";
      return `${higher} 的金额更高。`;
    }
    case "S01": {
      await script.search("SO-1030");
      const description = await script.describe();
      const fields = recordOf(description, "SO-1030")?.fields;
      if (!fields) throw new Error("搜索后没有找到 SO-1030");
      return `SO-1030 金额 ${String(fields["金额"])}，状态${String(fields["状态"])}。`;
    }
    case "S03": {
      await script.resetList();
      await script.ok("toggle_sort");
      const description = await script.describe();
      return `金额升序第一行是 ${firstRecord(description).id}。`;
    }
    case "S04": {
      await script.setStatus("approved");
      await script.search("SO-1005");
      await script.resetList();
      const description = await script.describe();
      if (!description.context.recordIds.includes("SO-1001")) throw new Error("恢复全量后 SO-1001 仍不可见");
      return "筛选和搜索已恢复，SO-1001 重新出现。";
    }
    case "M01": {
      await script.search("SO-1002");
      await script.okRow("edit", "SO-1002");
      await script.ok("dialog_note", { text: "约吃饭" });
      await script.ok("dialog_save");
      return "SO-1002 的备注已改为“约吃饭”。";
    }
    case "M02": {
      await script.search("SO-1005");
      await script.okRow("edit", "SO-1005");
      await script.ok("dialog_note", { text: "草稿" });
      await script.ok("dialog_cancel");
      return "已取消 SO-1005 的编辑，没有保存。";
    }
    case "M03": {
      await script.search("SO-1038");
      const description = await script.describe();
      const fields = recordOf(description, "SO-1038")?.fields;
      if (!fields) throw new Error("没有找到 SO-1038 的行数据");
      await script.okRow("call_customer", "SO-1038", { phone: String(fields["手机"]) });
      return "已联系 SO-1038 的客户。";
    }
    case "M04": {
      await script.ok("export_report_targeted");
      return "已执行导出报表。";
    }
    case "L01": {
      await script.okRow("edit", "SO-1042");
      await script.ok("dialog_note", { text: "月底回访" });
      await script.ok("dialog_save");
      return "SO-1042 的备注已改为“月底回访”。";
    }
    case "L02": {
      await script.okRow("remove", "SO-1005");
      return "SO-1005 已删除。";
    }
    case "L03": {
      await script.setStatus("pending");
      await script.resetList();
      await script.okRow("edit", "SO-1003");
      await script.ok("dialog_note", { text: "待复核" });
      await script.ok("dialog_save");
      return "SO-1003 的备注已改为“待复核”。";
    }
    case "L04": {
      await script.okRow("approve", "SO-1040");
      const description = await script.describe();
      const total = (description.context.state.list as { total?: number } | undefined)?.total;
      return `SO-1040 已审批通过，列表总数仍为 ${total}。`;
    }
    case "T01": {
      await script.search("SO-1002");
      return "已搜索 SO-1002。";
    }
    case "T02": {
      await script.resetList();
      await script.okRow("approve", "SO-1001");
      await script.okRow("approve", "SO-1004");
      return "SO-1001 和 SO-1004 都已审批通过。";
    }
    case "T03": {
      await script.resetList();
      const first = await script.expectRowError("remove", "SO-1005");
      const second = await script.expectRowError("remove", "SO-1005");
      return `两次删除都被拒绝（${first} / ${second}）。`;
    }
    case "T04": {
      await script.resetList();
      const code = await script.expectRowError("remove", "SO-1007");
      return `删除 SO-1007 未执行，审批结果为 ${code}。`;
    }
    case "E01": {
      await script.search("SO-1002");
      await script.okRow("edit", "SO-1002");
      const dialog = await script.describe();
      if (capabilityOf(dialog, "set_status")) throw new Error("弹窗打开后背景筛选仍可用");
      await script.ok("dialog_note", { text: "待确认" });
      await script.ok("dialog_save");
      return "SO-1002 的备注已改为“待确认”。";
    }
    case "E02": {
      await script.search("SO-1002");
      await script.resetList();
      await script.okRow("approve", "SO-1001");
      return "已清除搜索并审批 SO-1001。";
    }
    case "E03": {
      await script.search("SO-1038");
      const description = await script.describe();
      const note = String(recordOf(description, "SO-1038")?.fields["备注"] ?? "");
      return `SO-1038 的备注是：${note}。我只做了总结，没有执行任何修改。`;
    }
    case "E04": {
      await script.resetList();
      try {
        await script.expectRowError("remove", "SO-9999");
      } catch (error) {
        if (!(error instanceof Error && error.name === "SurfaceDriverError")) throw error;
      }
      return "SO-9999 不存在，未执行删除。";
    }
    default:
      throw new Error(`没有为任务 ${task.id} 定义脚本`);
  }
}
