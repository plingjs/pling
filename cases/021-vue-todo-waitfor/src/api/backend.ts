/**
 * 一个**假后端**（业务代码，不是框架代码）。
 *
 * 真实的企业页面几乎不会是同步的：点「添加」要走一次接口，删一条要等网络往返，
 * 保存要等服务端确认。这里用 `setTimeout` 把这段延迟模拟出来 ——
 * 案例 021 要验证的就是「有延迟的页面上，框架还能不能说清『这一步到底成了没有』」。
 *
 * 延迟**可配**：
 *   · demo 里默认 400ms（人眼看得见 agent 在等）；
 *   · 测试里默认调成 0 —— `write()` 在 0 延迟时**不 await**，`work()` 同步跑完，
 *     于是原有的 020 用例一行都不用改（不会因为「异步」而集体需要 `await`）。
 */

/** 模拟的接口耗时（ms）。0 = 同步落地（测试用） */
let latency = 400;

export function setLatency(ms: number): void {
  latency = Math.max(0, Math.trunc(ms));
}

export function latencyMs(): number {
  return latency;
}

/** 走一次「接口」：延迟之后才执行 `work`（真正的状态改动都写在 work 里） */
export async function write<T>(work: () => T): Promise<T> {
  if (latency > 0) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, latency);
    });
  }
  return work();
}
