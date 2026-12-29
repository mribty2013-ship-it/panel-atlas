create table users (
  id uuid primary key default gen_random_uuid(),
  login text unique not null,
  password_hash text not null,
  role text not null check (role in ('admin', 'reseller', 'customer')),
  name text not null,
  phone text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

create table resellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references users(id),
  parent_reseller_id uuid references resellers(id),
  code text unique not null,
  city text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  credit_balance integer not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table plans (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name_fr text not null,
  name_ar text not null,
  months integer not null check (months > 0),
  active boolean not null default true,
  sort_order integer not null default 0
);

create table price_tiers (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid references resellers(id),
  min_volume integer not null check (min_volume >= 0),
  unit_price_mad numeric(12, 2) not null check (unit_price_mad >= 0),
  label text not null,
  created_at timestamptz not null default now()
);

create unique index price_tiers_scope_volume on price_tiers (coalesce(reseller_id, '00000000-0000-0000-0000-000000000000'), min_volume);

create table bonus_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('volume', 'active_rate')),
  threshold numeric(12, 2) not null,
  reward_kind text not null check (reward_kind in ('credits', 'percent', 'fixed_mad')),
  reward_value numeric(12, 2) not null,
  reseller_id uuid references resellers(id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid references users(id),
  reseller_id uuid not null references resellers(id),
  plan_id uuid not null references plans(id),
  customer_name text not null,
  customer_phone text,
  line_username text unique not null,
  line_password text not null,
  server_line_id text,
  status text not null default 'active' check (status in ('active', 'expired', 'suspended', 'disabled')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  units integer not null check (units > 0),
  created_via text not null default 'manual',
  created_at timestamptz not null default now()
);

create index subscriptions_reseller_idx on subscriptions (reseller_id);
create index subscriptions_status_idx on subscriptions (status);
create index subscriptions_expires_idx on subscriptions (expires_at);

create table sale_events (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references resellers(id),
  subscription_id uuid references subscriptions(id),
  kind text not null check (kind in ('new', 'renew')),
  units integer not null check (units > 0),
  sold_at timestamptz not null default now()
);

create index sale_events_reseller_sold_idx on sale_events (reseller_id, sold_at);

create table credit_ledger (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references resellers(id),
  delta integer not null,
  reason text not null,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references resellers(id),
  amount_mad numeric(12, 2) not null check (amount_mad > 0),
  paid_at date not null,
  method text,
  note text,
  recorded_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table bonus_awards (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references resellers(id),
  rule_id uuid not null references bonus_rules(id),
  period text not null,
  qualified boolean not null,
  metric_value numeric(12, 2) not null,
  status text not null default 'pending' check (status in ('pending', 'granted', 'rejected')),
  granted_at timestamptz,
  granted_by uuid references users(id),
  unique (reseller_id, rule_id, period)
);

create table settings (
  key text primary key,
  value text not null
);

create table sessions (
  id text primary key,
  user_id uuid not null references users(id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table app_secrets (
  key text primary key,
  value text not null
);

create table login_attempts (
  id uuid primary key default gen_random_uuid(),
  login text not null,
  attempted_at timestamptz not null default now()
);

create index login_attempts_login_idx on login_attempts (login, attempted_at);
