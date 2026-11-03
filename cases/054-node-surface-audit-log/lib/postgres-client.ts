export interface SqlResult<T> {
  rows: T[];
}

export interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<SqlResult<T>>;
}

export interface SqlTransaction extends SqlExecutor {}

export interface SqlClient extends SqlExecutor {
  withTransaction<T>(run: (tx: SqlTransaction) => Promise<T>): Promise<T>;
}

interface PgClientLike {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<SqlResult<T>>;
  release(): void;
}

interface PgPoolLike {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<SqlResult<T>>;
  connect(): Promise<PgClientLike>;
}

/** `pg.Pool` 的最小包装；案例本身不 import `pg`，企业可替换为任意兼容驱动。 */
export function createPgSqlClient(pool: PgPoolLike): SqlClient {
  return {
    query: (sql, params = []) => pool.query(sql, params),
    async withTransaction(run) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await run({ query: (sql, params = []) => client.query(sql, params) });
        await client.query("commit");
        return result;
      } catch (error) {
        try {
          await client.query("rollback");
        } catch {
          // 保留原始事务错误；连接池会回收坏连接。
        }
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

interface PGliteTransactionLike {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<SqlResult<T>>;
}

interface PGliteLike {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<SqlResult<T>>;
  transaction<T>(run: (tx: PGliteTransactionLike) => Promise<T>): Promise<T>;
}

/** 仅供测试：PGlite 在进程内执行真实 Postgres SQL，不依赖 Docker。 */
export function createPgliteSqlClient(db: PGliteLike): SqlClient {
  return {
    query: (sql, params = []) => db.query(sql, [...params]),
    withTransaction: (run) =>
      db.transaction((tx) => run({ query: (sql, params = []) => tx.query(sql, [...params]) })),
  };
}
