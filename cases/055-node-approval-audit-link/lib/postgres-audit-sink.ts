import type { SurfaceAuditErrorHandler, SurfaceAuditEvent, SurfaceAuditSink } from "@plingjs/surface";
import type { SqlExecutor } from "./postgres-client";

export interface PostgresSurfaceAuditSinkOptions {
  /** 复用宿主的 SQL 客户端 / 连接池；本包不持有数据库生命周期。 */
  sql: SqlExecutor;
  /** 可选错误出口；建议接日志 / 指标 / 告警。 */
  onError?: SurfaceAuditErrorHandler;
}

export interface PostgresSurfaceAuditSink {
  /** 直接交给 `createSurface({ onAudit })`。 */
  sink: SurfaceAuditSink;
  /** 直接交给 `createSurface({ onAuditError })`；写入失败不会被静默吞掉。 */
  onError: SurfaceAuditErrorHandler;
  /** 等待当前排队的审计写入结束；用于优雅停机与测试。 */
  flush(): Promise<void>;
}

const INSERT_AUDIT = `
  insert into surface_audit (
    at, request_id, user_id, agent_id, session_id, capability, record_id,
    outcome, error_code, duration_ms, approval_id, metadata
  ) values (
    $1::timestamptz, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb
  )
`;

function metadataOf(event: SurfaceAuditEvent): string {
  return JSON.stringify({
    protocol: event.protocol,
    method: event.method,
    ...(event.delegationId ? { delegationId: event.delegationId } : {}),
  });
}

/**
 * 把 Surface 审计事件写入 `surface_audit`。
 *
 * 只写身份 / 能力 / 结果元数据，不写 input、响应正文、token、Cookie 或完整敏感值。
 * 写入在单个实例内串行排队：保留事件顺序，也避免瞬时失败产生并发写风暴。
 */
export function createPostgresSurfaceAuditSink(
  options: PostgresSurfaceAuditSinkOptions,
): PostgresSurfaceAuditSink {
  let tail: Promise<void> = Promise.resolve();

  const write = async (event: SurfaceAuditEvent): Promise<void> => {
    await options.sql.query(INSERT_AUDIT, [
      event.at,
      event.requestId || null,
      event.userId ?? null,
      event.agentId ?? null,
      event.sessionId ?? null,
      event.capability ?? null,
      event.record ?? null,
      event.outcome,
      event.code ?? null,
      event.durationMs,
      event.approvalId ?? null,
      metadataOf(event),
    ]);
  };

  return {
    sink(event) {
      const job = tail.then(() => write(event));
      tail = job.then(
        () => undefined,
        () => undefined,
      );
      return job;
    },
    onError(error, event) {
      return options.onError?.(error, event);
    },
    flush() {
      return tail;
    },
  };
}
