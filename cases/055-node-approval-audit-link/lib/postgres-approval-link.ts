import type { SurfaceExecutionContext, SurfaceExecutionResult } from "@plingjs/surface";
import type { SqlExecutor } from "./postgres-client";

export interface PostgresApprovalEvidenceLookupOptions {
  sql: SqlExecutor;
}

/** 只读审批关联；不返回 challengeToken、receipt token 或任何 hash。 */
export interface PostgresApprovalEvidenceLookup {
  findApprovalId(context: SurfaceExecutionContext): Promise<string | null>;
}

export interface AttachApprovalEvidenceOptions {
  /** 关联查询失败时通知宿主；业务与审计写入仍继续。 */
  onError?: (error: unknown, context: SurfaceExecutionContext) => void;
}

export type SurfaceExecute = (
  id: string,
  argsJson?: string,
  context?: SurfaceExecutionContext,
) => Promise<SurfaceExecutionResult>;

const FIND_APPROVAL = `
  select challenge_id
  from approval_challenges
  where request_id = $1
    and capability = $2
    and record_id is not distinct from $3
    and user_id = $4
    and agent_id = $5
    and session_id = $6
    and consumed_at is not null
  order by consumed_at desc
  limit 1
`;

/**
 * 生产查询：用 requestId + 完整绑定定位已消费的审批挑战。
 *
 * 不查 receipt token/hash；`challenge_id` 是适合进入审计的公开关联 id。索引见
 * `docs/production/postgres-schema.sql` 的 `approval_challenges_request_idx`。
 */
export function createPostgresApprovalEvidenceLookup(
  options: PostgresApprovalEvidenceLookupOptions,
): PostgresApprovalEvidenceLookup {
  return {
    async findApprovalId(context) {
      const session = context.session;
      if (!session) return null;
      const rows = await options.sql.query<{ challenge_id: string }>(FIND_APPROVAL, [
        context.requestId,
        context.capability,
        context.record ?? null,
        session.userId,
        session.agentId,
        session.sessionId,
      ]);
      return rows.rows[0]?.challenge_id ?? null;
    },
  };
}

/**
 * 包一层现有 executor：执行完成后补审批证据，再交给 Surface 写审计。
 *
 * 查询失败是**审计关联失败**，不是业务失败：仍返回原执行结果，让审计行以
 * `approval_id = null` 落库，同时把错误交给日志 / 指标 / 告警。
 */
export function withApprovalEvidence(
  execute: SurfaceExecute,
  lookup: PostgresApprovalEvidenceLookup,
  options: AttachApprovalEvidenceOptions = {},
): SurfaceExecute {
  return async (id, argsJson, context) => {
    const result = await execute(id, argsJson, context);
    if (!context?.session) return result;
    try {
      const approvalId = await lookup.findApprovalId(context);
      return approvalId ? { ...result, approval: { id: approvalId } } : result;
    } catch (error) {
      try {
        options.onError?.(error, context);
      } catch {
        // 审计关联的错误处理自身失败也不能改变业务结果。
      }
      return result;
    }
  };
}
