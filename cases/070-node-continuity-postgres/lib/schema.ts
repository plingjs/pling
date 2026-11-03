import type { SqlClient } from "./sql";

/**
 * 表只保存脱敏检查点与租约元数据，不保存 DOM、截图、Cookie、JWT 或敏感真值。
 * 生产迁移应使用独立 migration 工具；这里保留可直接审阅的最小 schema。
 */
export const CONTINUITY_SCHEMA = `
create table if not exists pling_continuity_tasks (
  user_id text not null,
  session_id text not null,
  revision integer not null check (revision > 0),
  status text not null check (status in ('active', 'suspended', 'done')),
  goal text,
  envelope jsonb not null,
  owner_id text,
  lease_id text,
  lease_expires_at bigint,
  updated_at bigint not null,
  primary key (user_id, session_id),
  check (
    (owner_id is null and lease_id is null and lease_expires_at is null)
    or (owner_id is not null and lease_id is not null and lease_expires_at is not null)
  )
);

create index if not exists pling_continuity_tasks_user_updated
  on pling_continuity_tasks (user_id, updated_at desc);
`;

export async function ensureContinuitySchema(sql: SqlClient): Promise<void> {
  for (const statement of CONTINUITY_SCHEMA.split(";").map((item) => item.trim()).filter(Boolean)) {
    await sql.query(statement);
  }
}
