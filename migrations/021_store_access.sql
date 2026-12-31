-- Boutique fermée par défaut. Un client n'entre qu'avec un accès accordé par son vendeur.

create table if not exists store_accesses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  reseller_id uuid not null references resellers(id),
  kind text not null check (kind in ('link', 'code')),
  secret_hash text not null,
  label text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create unique index if not exists store_accesses_secret_uidx on store_accesses (secret_hash);
create index if not exists store_accesses_reseller_idx on store_accesses (reseller_id, created_at desc);

create table if not exists store_access_sessions (
  id uuid primary key default gen_random_uuid(),
  access_id uuid not null references store_accesses(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists store_code_attempts (
  id bigserial primary key,
  ip text not null default '',
  attempted_at timestamptz not null default now()
);

create index if not exists store_code_attempts_ip_idx on store_code_attempts (ip, attempted_at);

create table if not exists store_renewal_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  reseller_id uuid not null references resellers(id),
  subscription_id uuid not null references subscriptions(id),
  plan_id uuid not null references plans(id),
  access_id uuid references store_accesses(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references users(id)
);

create index if not exists store_renewal_requests_reseller_idx
  on store_renewal_requests (reseller_id, status, created_at desc);
