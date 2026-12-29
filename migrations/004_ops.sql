-- Trials, credit requests, overdue rule, notifications, targets, audit, 2FA, max connections.

alter table subscriptions add column if not exists is_trial boolean not null default false;
alter table subscriptions add column if not exists trial_converted_at timestamptz;
alter table subscriptions add column if not exists max_connections integer not null default 1;

alter table resellers add column if not exists monthly_target integer not null default 0;

alter table users add column if not exists totp_secret text;
alter table users add column if not exists totp_enabled boolean not null default false;

create table if not exists credit_requests (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references resellers(id),
  amount integer not null check (amount > 0),
  method text,
  note text,
  receipt_mime text,
  receipt_bytes bytea,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid references users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  kind text not null,
  body text not null,
  href text,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references users(id),
  action text not null,
  detail text not null,
  entity text,
  entity_id text,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on audit_log (created_at desc);

create table if not exists login_challenges (
  id text primary key,
  user_id uuid not null references users(id),
  expires_at timestamptz not null
);

insert into settings (key, value) values
  ('trial_hours', '24'),
  ('trial_daily_limit', '5'),
  ('overdue_warn_days', '3'),
  ('overdue_block_days', '15'),
  ('low_credit', '80'),
  ('max_connections', '1')
on conflict (key) do nothing;

update resellers set monthly_target = 36000 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
update resellers set monthly_target = 12000 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
update resellers set monthly_target = 8000 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6';

insert into subscriptions (
  customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via, is_trial, max_connections
)
select null, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'Essai Nord', '0677222001', 'essai.nord.1', 'demo', 'mock-essai-nord-1', 'active',
  now() - interval '2 hours', now() + interval '22 hours', 1, 'trial', true, 1
where not exists (select 1 from subscriptions where line_username = 'essai.nord.1');

insert into subscriptions (
  customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via, is_trial, trial_converted_at, max_connections
)
select null, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'Essai converti', '0677222002', 'essai.tanger.1', 'demo', 'mock-essai-tanger-1', 'active',
  now() - interval '3 days', now() + interval '27 days', 1, 'trial', false, now() - interval '2 days', 1
where not exists (select 1 from subscriptions where line_username = 'essai.tanger.1');

insert into sale_events (reseller_id, subscription_id, kind, units, sold_at)
select s.reseller_id, s.id, 'new', 1, s.trial_converted_at
from subscriptions s
where s.line_username = 'essai.tanger.1'
  and not exists (select 1 from sale_events e where e.subscription_id = s.id);

insert into credit_requests (reseller_id, amount, method, note, status)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 2000, 'virement', 'Demande de crédits décembre', 'pending'
where not exists (select 1 from credit_requests where note = 'Demande de crédits décembre');

insert into credit_requests (reseller_id, amount, method, note, status)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', 300, 'espèces', 'Dépôt espèces Tanger', 'pending'
where not exists (select 1 from credit_requests where note = 'Dépôt espèces Tanger');

insert into audit_log (actor_user_id, action, detail, entity, entity_id)
select '11111111-1111-4111-8111-111111111111', 'seed', 'Données de démonstration chargées', 'system', 'seed'
where not exists (select 1 from audit_log where action = 'seed');
