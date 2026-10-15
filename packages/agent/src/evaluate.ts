import type { HookRegistry } from "./hooks";

/**
 * 评测：没有评测，优化无从谈起。
 *
 * 三种断言（对应三种「不该发生」）：
 *   expectIncludes  —— 最终回答里必须有某个事实
 *   expectTools     —— 该调用到的动作必须被调用（任务真的做了）
 *   expectNotTools  —— **不该**被调用的动作一次都不能出现
 *                      （正好表达 pageelf 的两条信条：未声明不可操作、危险动作要被拦住）
 *
 * 每个用例之间必须 reset —— 评测语义是「用例之间无状态」，共享历史会让结果不可复现。
 */
export interface EvalCase {
  name?: string;
  input: string;
  expectIncludes?: readonly string[];
  /** 期望被调用到的动作 id（页面原始 id） */
  expectTools?: readonly string[];
  expectNotTools?: readonly string[];
}

export interface EvalCaseResult {
  name: string;
  passed: boolean;
  answer: string;
  toolsUsed: string[];
  error?: string;
}

export interface EvalReport {
  results: EvalCaseResult[];
  passed: number;
  total: number;
  passRate: number;
}

export interface EvaluateOptions {
  run: (input: string) => Promise<string>;
  /** 借宿主的钩子注册表采集「调用了哪些动作」（跑完自动卸载） */
  hooks: HookRegistry;
  cases: readonly EvalCase[];
  reset?: () => void;
}

export async function runEvaluation(options: EvaluateOptions): Promise<EvalReport> {
  const called: string[] = [];
  const off = options.hooks.addPreToolUse(({ id }) => {
    called.push(id);
  });

  try {
    const results: EvalCaseResult[] = [];
    for (const testCase of options.cases) {
      options.reset?.();
      const before = called.length;

      let answer = "";
      let error: string | undefined;
      try {
        answer = await options.run(testCase.input);
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
      }

      const toolsUsed = [...new Set(called.slice(before))];
      const passIncludes = (testCase.expectIncludes ?? []).every((keyword) => answer.includes(keyword));
      const passTools = (testCase.expectTools ?? []).every((id) => toolsUsed.includes(id));
      const passNotTools = !(testCase.expectNotTools ?? []).some((id) => toolsUsed.includes(id));

      results.push({
        name: testCase.name ?? testCase.input,
        passed: !error && passIncludes && passTools && passNotTools,
        answer,
        toolsUsed,
        ...(error ? { error } : {}),
      });
    }

    const passed = results.filter((result) => result.passed).length;
    return {
      results,
      passed,
      total: results.length,
      passRate: results.length ? Number((passed / results.length).toFixed(2)) : 0,
    };
  } finally {
    off();
  }
}

export function formatReport(report: EvalReport): string {
  const lines = report.results.map(
    (result) => `${result.passed ? "✅" : "❌"} ${result.name}  [${result.toolsUsed.join(" → ") || "无动作"}]`,
  );
  return [...lines, `通过 ${report.passed}/${report.total}（${Math.round(report.passRate * 100)}%）`].join("\n");
}
