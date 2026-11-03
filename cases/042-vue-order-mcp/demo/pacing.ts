/**
 * 演示节奏（**demo 专用**）。
 *
 * 脚本模型跑得比人快太多：弹窗「唰」地开完又关，人根本看不清发生了什么。
 * 所以在演示里补上两段时间：
 *
 * - `minActionIntervalMs`：交给**框架**（`<AgentDock :config>` → `LoopOptions.minActionIntervalMs`），
 *   两次动作之间的最小间隔 —— 管的是**同一批**里的多个动作；
 * - `stepDelayMs`：脚本模型自己加在每次调用之前的等待 —— 真模型不用这一步，
 *   每一轮本来就有网络往返的延迟。
 *
 * 放在这个文件里是为了**可测**：测试把两个数调成 0，同一条路径就能瞬间跑完。
 */
export const pacing = {
  stepDelayMs: 600,
  minActionIntervalMs: 500,
};
