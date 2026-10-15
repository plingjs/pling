/** 结构化错误码（对应参考实现的 ToolError 体系） */
export type ActionErrorCode =
  | "DUPLICATE_ACTION_ID"
  | "DUPLICATE_STATE_KEY"
  | "ACTION_NOT_FOUND"
  | "INVALID_ARGS"
  | "INVALID_PARAMS"
  | "PERMISSION_DENIED"
  | "ACTION_UNAVAILABLE"
  | "EXECUTION_FAILED"
  | "HOOK_BLOCKED"
  | "LOOP_DETECTED";

export interface ErrorResult {
  error: { code: ActionErrorCode; message: string };
}

export interface OkResult<T = unknown> {
  result: T;
}

/** 执行结果：要么成功，要么结构化错误（永远不抛给上层循环） */
export type ExecResult<T = unknown> = OkResult<T> | ErrorResult;

/** 业务错误：会被转成结构化结果回填给模型，而不是让循环崩溃 */
export class ActionError extends Error {
  readonly code: ActionErrorCode;

  constructor(code: ActionErrorCode, message: string) {
    super(message);
    this.name = "ActionError";
    this.code = code;
  }

  toResult(): ErrorResult {
    return { error: { code: this.code, message: this.message } };
  }
}
