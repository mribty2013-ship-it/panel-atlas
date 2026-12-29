-- IA Player devices waiting for reseller activation.

alter table tenants add column if not exists player_code text;

update tenants set player_code = upper(slug) where player_code is null or player_code = '';

create unique index if not exists tenants_player_code_idx on tenants (player_code);

create table if not exists player_devices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  mac text not null,
  device_key_hash text not null,
  platform text not null default 'web',
  app_version text,
  device_token_hash text,
  status text not null default 'pending' check (status in ('pending', 'active', 'transferred', 'revoked')),
  subscription_id uuid references subscriptions(id),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (tenant_id, mac)
);

create index if not exists player_devices_status_idx on player_devices (tenant_id, status, last_seen_at desc);
