/**
 * Credit ledger. Every amount is an integer of USDC base units (6 decimals), so 1 USDC = 1,000,000.
 * `accounts` holds the running totals; `entries` is the append-only record they must always equal.
 */
/** Raise this with every change below. Databases already at this version skip the script entirely. */
export const SCHEMA_VERSION = 10;
export const SCHEMA = `
create table if not exists schema_version (only_row boolean primary key default true check (only_row), version int not null);
create table if not exists accounts (
  id bigserial primary key,
  wallet text not null unique check (wallet = lower(wallet) and wallet ~ '^0x[0-9a-f]{40}$'),
  balance bigint not null default 0 check (balance >= 0),
  held bigint not null default 0 check (held >= 0),
  created_at timestamptz not null default now(),
  check (held <= balance)
);
create table if not exists entries (
  id bigserial primary key,
  account_id bigint not null references accounts(id),
  kind text not null check (kind in ('deposit','inference','gpu','refund','adjustment')),
  amount bigint not null check (amount <> 0),
  balance_after bigint not null check (balance_after >= 0),
  ref text not null,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (kind, ref)
);
create index if not exists entries_account on entries(account_id, id desc);
create index if not exists entries_day on entries(kind, created_at);
create table if not exists holds (
  id uuid primary key default gen_random_uuid(),
  account_id bigint not null references accounts(id),
  purpose text not null check (purpose in ('inference','gpu','refund')),
  ref text not null,
  amount bigint not null check (amount > 0),
  charged bigint,
  status text not null default 'open' check (status in ('open','settled','released')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (purpose, ref)
);
create index if not exists holds_open on holds(status, expires_at);
create table if not exists deposits (
  chain_id int not null,
  tx_hash text not null check (tx_hash = lower(tx_hash)),
  log_index int not null,
  account_id bigint not null references accounts(id),
  amount bigint not null check (amount > 0),
  block_number bigint not null,
  block_hash text not null,
  created_at timestamptz not null default now(),
  primary key (chain_id, tx_hash, log_index)
);
create table if not exists refunds (
  id uuid primary key default gen_random_uuid(),
  account_id bigint not null references accounts(id),
  hold_id uuid not null unique references holds(id),
  amount bigint not null check (amount > 0),
  status text not null default 'requested' check (status in ('requested','paid','cancelled')),
  paid_tx text,
  paid_log int,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (paid_tx, paid_log)
);
create unique index if not exists refunds_one_open on refunds(account_id) where status = 'requested';
create table if not exists requests (
  id uuid not null,
  account_id bigint not null references accounts(id),
  model text not null,
  status text not null default 'running' check (status in ('running','done','stopped','failed')),
  hold_id uuid references holds(id),
  input_tokens int,
  output_tokens int,
  cost bigint,
  created_at timestamptz not null default now(),
  primary key (account_id, id)
);
-- What the request cost at the provider, at worst. Counts toward the daily cap even when the user pays nothing.
alter table requests add column if not exists exposure bigint not null default 0;
alter table requests add column if not exists stop boolean not null default false;
create index if not exists requests_day on requests(created_at);
create index if not exists requests_hold on requests(hold_id);
create table if not exists rentals (
  id uuid primary key,
  account_id bigint not null references accounts(id),
  gpu_id text not null,
  gpu_name text not null,
  cloud text not null check (cloud in ('SECURE','COMMUNITY')),
  rate bigint not null check (rate > 0),
  minutes int not null check (minutes > 0),
  hold_id uuid not null references holds(id),
  provider_id text unique,
  status text not null default 'requested' check (status in ('requested','starting','running','stopping','stopped','failed')),
  ssh jsonb,
  reason text,
  cost bigint,
  requested_at timestamptz not null default now(),
  billing_from timestamptz,
  last_seen timestamptz,
  stop_at timestamptz,
  closed_at timestamptz
);
drop index if exists rentals_one_active;
alter table rentals drop constraint if exists rentals_status_check;
alter table rentals add constraint rentals_status_check check (status in ('requested','starting','running','pausing','paused','stopping','stopped','failed'));
alter table rentals add column if not exists template text not null default 'pytorch';
alter table rentals add column if not exists disk_gb int not null default 20;
alter table rentals add column if not exists volume_gb int not null default 0;
alter table rentals add column if not exists web boolean not null default false;
alter table rentals add column if not exists idle_rate bigint not null default 0;
alter table rentals add column if not exists paused_minutes int not null default 0;
alter table rentals add column if not exists run_secs double precision not null default 0;
alter table rentals add column if not exists idle_secs double precision not null default 0;
alter table rentals add column if not exists idle_from timestamptz;
alter table rentals add column if not exists asked_at timestamptz;
alter table rentals add column if not exists metrics jsonb;
create index if not exists rentals_open on rentals(account_id) where status not in ('stopped','failed');
create table if not exists gpu_caps (
  account_id bigint primary key references accounts(id),
  daily bigint not null check (daily > 0)
);
create table if not exists sessions (
  token_hash text primary key,
  account_id bigint not null references accounts(id),
  expires_at timestamptz not null
);
create table if not exists nonces (
  nonce text primary key,
  expires_at timestamptz not null
);
-- Operator trials of real machines. One row per approval, ever.
create table if not exists trials (
  id uuid primary key,
  approval text not null unique,
  gpu text not null,
  template text not null,
  hourly bigint not null check (hourly > 0),
  worst bigint not null check (worst >= 0),
  minutes int not null,
  pod_id text,
  status text not null default 'starting' check (status in ('starting','live','deleting','deleted','failed')),
  deadline timestamptz not null,
  beat_at timestamptz not null default now(),
  guard_at timestamptz,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  note text
);
create unique index if not exists trials_one_open on trials((true)) where status in ('starting','live','deleting');
-- Free answers, for the shared limits. "who" is a keyed hash; rows are deleted after two days.
create table if not exists free_runs (
  id uuid primary key default gen_random_uuid(),
  who text not null,
  units int not null check (units >= 0),
  tokens bigint not null default 0,
  at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists free_runs_at on free_runs(at);
-- v7: accounts belong to one chain. Rows from before stay as history.
alter table accounts add column if not exists chain_id int;
update accounts set chain_id = 46630 where chain_id is null;
alter table accounts alter column chain_id set not null;
alter table accounts drop constraint if exists accounts_wallet_key;
create unique index if not exists accounts_chain_wallet on accounts(chain_id, wallet);
delete from sessions s using accounts a where a.id = s.account_id and a.chain_id = 46630;
-- v8: SOREYA's own index of ERC-20 Transfer logs, read over public RPC. A target is one token or one wallet,
-- indexed over [low, high]; it is complete once low reaches origin (a token's creation block, or 0 for a wallet).
create table if not exists idx_targets (
  chain_id int not null,
  kind text not null check (kind in ('token','wallet')),
  address text not null check (address = lower(address) and address ~ '^0x[0-9a-f]{40}$'),
  origin bigint not null default 0,
  low bigint,
  high bigint,
  high_hash text,
  span bigint not null default 1000000,
  rows bigint not null default 0,
  capped boolean not null default false,
  lease_until timestamptz,
  error text,
  created_at timestamptz not null default now(),
  synced_at timestamptz,
  primary key (chain_id, kind, address)
);
create table if not exists idx_transfers (
  chain_id int not null,
  block_number bigint not null,
  block_hash text not null,
  tx_hash text not null,
  log_index int not null,
  token text not null,
  "from" text not null,
  "to" text not null,
  value numeric(78,0) not null,
  at timestamptz not null,
  primary key (chain_id, tx_hash, log_index)
);
create index if not exists idx_transfers_token on idx_transfers(chain_id, token, block_number desc);
create index if not exists idx_transfers_from on idx_transfers(chain_id, "from", block_number desc);
create index if not exists idx_transfers_to on idx_transfers(chain_id, "to", block_number desc);
create table if not exists idx_tokens (
  chain_id int not null,
  address text not null,
  name text,
  symbol text,
  decimals int,
  checked_at timestamptz not null default now(),
  primary key (chain_id, address)
);
create table if not exists idx_txs (
  chain_id int not null,
  hash text not null,
  block_number bigint not null,
  at timestamptz not null,
  "from" text not null,
  "to" text,
  created text,
  value numeric(78,0) not null,
  fee numeric(78,0),
  status text,
  method text,
  primary key (chain_id, hash)
);
-- v9: the one network this database serves, recorded once (server/db.ts). Mainnet and testnet never share a database.
create table if not exists db_network (only_row boolean primary key default true check (only_row), chain_id int not null, bound_at timestamptz not null default now());
create table if not exists heartbeats (
  name text primary key,
  at timestamptz not null
);

create or replace function soreya_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'append-only table';
end $$;
drop trigger if exists entries_append_only on entries;
create trigger entries_append_only before update or delete on entries for each row execute function soreya_append_only();
drop trigger if exists deposits_append_only on deposits;
create trigger deposits_append_only before update or delete on deposits for each row execute function soreya_append_only();
-- v10: set once the operator starts paying a refund, so its owner can't cancel it and keep both the USDC and the credit.
alter table refunds add column if not exists paying_at timestamptz;
insert into schema_version(version) values (${SCHEMA_VERSION}) on conflict (only_row) do update set version = greatest(schema_version.version, excluded.version);
`;
