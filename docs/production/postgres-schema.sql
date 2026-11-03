-- Pling production reference schema (Postgres 14+).
-- This file is a blueprint, not a migration managed by the framework.
-- Token values never live here; only their SHA-256 hashes do.

create table if not exists delegation_credentials (
  credential_id text primary key,
  delegation_id text not null,
  session_id text not null,
  user_id text not null,
  agent_id text not null,
  token_hash char(64) not null,
  scope text[] not null,
  issued_at bigint not null,
  expires_at bigint not null,
  revoked_at bigint,
  replaced_by text references delegation_credentials (credential_id) deferrable initially deferred,
  created_at timestamptz not null default now(),
  constraint delegation_credentials_token_hash_unique unique (token_hash),
  constraint delegation_credentials_scope_nonempty check (cardinality(scope) > 0),
  constraint delegation_credentials_expiry check (expires_at > issued_at),
  constraint delegation_credentials_revoked check (revoked_at is null or revoked_at >= issued_at)
);

create index if not exists delegation_credentials_user_delegation_idx
  on delegation_credentials (user_id, delegation_id);
create index if not exists delegation_credentials_session_idx
  on delegation_credentials (session_id);
create index if not exists delegation_credentials_active_expiry_idx
  on delegation_credentials (expires_at)
  where revoked_at is null;

-- Credential mutation and outbox insert belong to the same transaction.
create table if not exists delegation_outbox (
  event_id bigserial primary key,
  dedupe_key text not null,
  user_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  published_at timestamptz,
  attempts integer not null default 0,
  last_error text,
  constraint delegation_outbox_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint delegation_outbox_dedupe_key_unique unique (dedupe_key)
);

create index if not exists delegation_outbox_pending_idx
  on delegation_outbox (next_attempt_at)
  where published_at is null;

-- Metadata only: no input arguments, response bodies, tokens or cookies.
create table if not exists surface_audit (
  audit_id bigserial primary key,
  at timestamptz not null default now(),
  request_id text,
  user_id text,
  agent_id text,
  session_id text,
  capability text,
  record_id text,
  outcome text not null,
  error_code text,
  duration_ms integer,
  approval_id text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists surface_audit_user_time_idx
  on surface_audit (user_id, at desc);
create index if not exists surface_audit_session_time_idx
  on surface_audit (session_id, at desc);
create index if not exists surface_audit_request_idx
  on surface_audit (request_id);
create index if not exists surface_audit_approval_idx
  on surface_audit (approval_id)
  where approval_id is not null;

-- Optional SQL fallback; Redis is usually the hot path.
create table if not exists surface_replay_keys (
  session_id text not null,
  request_id text not null,
  expires_at bigint not null,
  primary key (session_id, request_id)
);

create index if not exists surface_replay_keys_expiry_idx
  on surface_replay_keys (expires_at);

-- Optional SQL fallback for environments without Redis.
create table if not exists surface_rate_limits (
  bucket_key text primary key,
  window_start bigint not null,
  count integer not null,
  expires_at bigint not null,
  constraint surface_rate_limits_count check (count >= 0)
);

-- Optional if the high-assurance approval flow from case 044 is used.
create table if not exists approval_challenges (
  challenge_id text primary key,
  challenge_hash char(64) not null unique,
  request_id text not null,
  capability text not null,
  record_id text,
  args_hash char(64) not null,
  user_id text not null,
  agent_id text not null,
  session_id text not null,
  expires_at bigint not null,
  consumed_at bigint,
  created_at timestamptz not null default now(),
  constraint approval_challenges_expiry check (expires_at > 0)
);

create index if not exists approval_challenges_request_idx
  on approval_challenges (request_id);

create table if not exists approval_receipts (
  receipt_hash char(64) primary key,
  challenge_id text not null references approval_challenges (challenge_id),
  user_id text not null,
  agent_id text not null,
  session_id text not null,
  expires_at bigint not null,
  consumed_at bigint,
  created_at timestamptz not null default now()
);

create index if not exists approval_receipts_challenge_idx
  on approval_receipts (challenge_id);
