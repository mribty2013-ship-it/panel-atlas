-- Multi-tenant SaaS, reminders, online payments, assistant log.

alter table users add column if not exists tenant_id uuid;
alter table users add column if not exists is_platform boolean not null default false;
alter table resellers add column if not exists tenant_id uuid;
alter table subscriptions add column if not exists tenant_id uuid;

create table if not exists tenants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  logo_url text,
  color_primary text not null default '#0f6e56',
  color_accent text not null default '#c4a574',
  custom_domain text unique,
  plan_code text not null default 'trial',
  line_limit integer not null default 500,
  status text not null default 'trial' check (status in ('trial', 'active', 'suspended')),
  trial_ends_at timestamptz,
  paid_until date,
  contact_whatsapp text,
  created_at timestamptz not null default now()
);

create table if not exists saas_plans (
  code text primary key,
  name_fr text not null,
  name_ar text not null,
  line_limit integer not null,
  price_mad numeric(12, 2) not null,
  trial_days integer not null default 0
);

insert into saas_plans (code, name_fr, name_ar, line_limit, price_mad, trial_days) values
  ('trial', 'Essai', 'تجربة', 500, 0, 14),
  ('starter', 'Starter', 'ستارتر', 5000, 490, 0),
  ('pro', 'Pro', 'برو', 25000, 1290, 0),
  ('scale', 'Scale', 'سكيل', 100000, 2490, 0)
on conflict (code) do nothing;

insert into tenants (id, slug, name, color_primary, color_accent, plan_code, line_limit, status, trial_ends_at, paid_until, contact_whatsapp)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001', 'atlas', 'Panel Atlas', '#0f6e56', '#c4a574', 'scale', 100000, 'active', null, (timezone('Africa/Casablanca', now()))::date + 30, '212600000000'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002', 'rif', 'Rif Vision', '#1d4e89', '#e0b15a', 'trial', 500, 'trial', now() + interval '10 days', null, '212611111111')
on conflict (id) do nothing;

update users set tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001' where tenant_id is null and is_platform = false;
update resellers set tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001' where tenant_id is null;
update subscriptions set tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001' where tenant_id is null;

insert into users (id, login, password_hash, role, name, phone, status, tenant_id, is_platform)
values
  ('11111111-1111-4111-8111-111111111199', 'atlas', '!', 'admin', 'Mohamed', '0600000099', 'active', null, true),
  ('11111111-1111-4111-8111-111111111198', 'rifadmin', '!', 'admin', 'Admin Rif', '0600000098', 'active', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002', false)
on conflict (id) do nothing;

insert into resellers (id, user_id, parent_reseller_id, code, city, status, credit_balance, notes, level, tenant_id, monthly_target)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa00b1', u.id, null, 'rif-grossiste', 'Al Hoceima', 'active', 40, 'Grossiste du tenant Rif', 'grossiste', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002', 200
from users u where u.login = 'rifadmin'
  and not exists (select 1 from resellers where code = 'rif-grossiste');

-- The Rif admin is a tenant owner, not a reseller. Add a separate grossiste login.
insert into users (id, login, password_hash, role, name, phone, status, tenant_id, is_platform)
values ('22222222-2222-4222-8222-222222222299', 'rifgros', '!', 'reseller', 'Grossiste Rif', '0600000097', 'active', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002', false)
on conflict (id) do nothing;

update resellers set user_id = '22222222-2222-4222-8222-222222222299' where code = 'rif-grossiste';

insert into subscriptions (
  customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via, tenant_id
)
select null, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa00b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'Client Rif ' || g, '06780000' || lpad(g::text, 2, '0'), 'rif.demo.' || g, 'demo', 'mock-rif-' || g,
  'active', now() - interval '5 days', now() + interval '20 days', 1, 'seed', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002'
from generate_series(1, 12) as g
where not exists (select 1 from subscriptions where line_username = 'rif.demo.1');

create table if not exists reminder_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id),
  channel text not null,
  recipient text not null,
  template text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'sample', 'failed')),
  detail text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table if not exists payment_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id),
  reseller_id uuid references resellers(id),
  customer_user_id uuid references users(id),
  kind text not null check (kind in ('credits', 'renew')),
  method text not null check (method in ('cmi', 'transfer', 'usdt', 'mock')),
  amount_mad numeric(12, 2) not null,
  credits integer,
  subscription_id uuid references subscriptions(id),
  plan_id uuid references plans(id),
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  receipt_mime text,
  receipt_bytes bytea,
  reference text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create table if not exists assistant_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  question text not null,
  answer text not null,
  provider text not null,
  created_at timestamptz not null default now()
);

insert into reminder_jobs (tenant_id, channel, recipient, template, body, status, detail)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001', 'whatsapp', '212677111001', 'renew_fr',
  'Bonjour Youssef, votre abonnement arrive à échéance. Répondez pour renouveler.',
  'sample', 'File d''exemple, aucun fournisseur branché'
where not exists (select 1 from reminder_jobs where recipient = '212677111001' and template = 'renew_fr');
