import type { ExecResult } from "@pageelf/core";

/**
 * 生命周期钩子 —— 业务方接管 agent 行为的**唯一**干净入口（插件扩展点）。
 *
 *   PreToolUse  动作执行**前**：可拦截（风控 / 合规 / 权限补充 / 二次校验）→ 返回 { blocked, reason }
 *   PostToolUse 动作执行**后**：可改写结果（脱敏 / 统计 / 埋点 / 补充上下文）
 *
 * 注册返回「移除函数」，插件卸载时调用 —— 没有这个返回值的钩子系统是内存泄漏源。
 */

export interface PreToolUsePayload {
  /** 页面声明里的原始 id */
  id: string;
  /** 给模型的工具名（id 的合法化形式） */
  tool: string;
  args: Record<string, unknown>;
  turn: number;
}

export interface PreToolUseResult {
  blocked?: boolean;
  reason?: string;
}

export interface PostToolUsePayload extends PreToolUsePayload {
  result: ExecResult;
}

export type PreToolUseHandler = (payload: PreToolUsePayload) => void | PreToolUseResult | Promise<void | PreToolUseResult>;
export type PostToolUseHandler = (payload: PostToolUsePayload) => void | Promise<void>;

export class HookRegistry {
  private readonly pre: PreToolUseHandler[] = [];
  private readonly post: PostToolUseHandler[] = [];

  addPreToolUse(handler: PreToolUseHandler): () => void {
    this.pre.push(handler);
    return () => remove(this.pre, handler);
  }

  addPostToolUse(handler: PostToolUseHandler): () => void {
    this.post.push(handler);
    return () => remove(this.post, handler);
  }

  /** 按注册顺序执行；任一返回 blocked 即中断（后续钩子不再跑） */
  async firePreToolUse(payload: PreToolUsePayload): Promise<{ blocked: boolean; reason?: string }> {
    for (const handler of this.pre) {
      const result = await handler(payload);
      if (result && result.blocked) return { blocked: true, reason: result.reason ?? "被钩子拦截" };
    }
    return { blocked: false };
  }

  /** 按注册顺序执行；钩子可就地改写 payload.result */
  async firePostToolUse(payload: PostToolUsePayload): Promise<void> {
    for (const handler of this.post) {
      await handler(payload);
    }
  }
}

function remove<T>(list: T[], item: T): void {
  const index = list.indexOf(item);
  if (index >= 0) list.splice(index, 1);
}
