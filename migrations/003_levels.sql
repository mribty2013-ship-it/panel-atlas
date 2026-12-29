-- Named levels, downline prices, renewal window, volume bonuses.
-- Additive only: existing published tables stay in place.

alter table resellers add column if not exists level text not null default 'grossiste';

update resellers set level = 'mini' where parent_reseller_id is not null;
update resellers set level = 'grossiste' where parent_reseller_id is null;

update users set name = 'Mini-grossiste Casa Nord' where login = 'souscasa';
update resellers set notes = 'Mini-grossiste de Casablanca' where code = 'casa-nord';

create table if not exists downline_tiers (
  id uuid primary key default gen_random_uuid(),
  parent_reseller_id uuid not null references resellers(id),
  reseller_id uuid references resellers(id),
  min_volume integer not null check (min_volume >= 0),
  unit_price_mad numeric(12, 2) not null check (unit_price_mad >= 0),
  label text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists downline_tiers_scope_volume
  on downline_tiers (
    parent_reseller_id,
    coalesce(reseller_id, '00000000-0000-0000-0000-000000000000'),
    min_volume
  );

create table if not exists volume_bonus_tiers (
  id uuid primary key default gen_random_uuid(),
  owner_reseller_id uuid references resellers(id),
  min_volume integer not null check (min_volume >= 0),
  bonus_mad numeric(12, 2) not null check (bonus_mad >= 0),
  label text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists volume_bonus_tiers_scope
  on volume_bonus_tiers (
    coalesce(owner_reseller_id, '00000000-0000-0000-0000-000000000000'),
    min_volume
  );

insert into settings (key, value) values
  ('expiry_soon_days', '7'),
  ('payment_due_day', '20')
on conflict (key) do nothing;

insert into volume_bonus_tiers (owner_reseller_id, min_volume, bonus_mad, label) values
  (null, 0, 0, 'Moins de 1 000'),
  (null, 1000, 150, 'Palier 1 000'),
  (null, 10000, 1200, 'Palier 10 000'),
  (null, 20000, 3500, 'Palier 20 000'),
  (null, 30000, 7000, 'Palier 30 000'),
  (null, 40000, 11000, 'Palier 40 000')
on conflict do nothing;

insert into users (id, login, password_hash, role, name, phone, status) values
  ('22222222-2222-4222-8222-222222222231', 'nord', '!', 'reseller', 'Grossiste Nord', '0670000001', 'active'),
  ('22222222-2222-4222-8222-222222222232', 'mininord', '!', 'reseller', 'Mini-grossiste Tanger', '0670000002', 'active'),
  ('22222222-2222-4222-8222-222222222233', 'minisud', '!', 'reseller', 'Mini-grossiste Marrakech', '0670000003', 'active'),
  ('22222222-2222-4222-8222-222222222234', 'miniest', '!', 'reseller', 'Mini-grossiste Oujda', '0670000004', 'active')
on conflict (id) do nothing;

insert into resellers (id, user_id, parent_reseller_id, code, city, status, credit_balance, notes, level) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', '22222222-2222-4222-8222-222222222231', null, 'nord-atlas', 'Tanger', 'active', 18000, 'Grossiste à environ 35 000 lignes par mois', 'grossiste'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', '22222222-2222-4222-8222-222222222232', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'nord-tanger', 'Tanger', 'active', 900, 'Mini-grossiste du Grossiste Nord', 'mini'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7', '22222222-2222-4222-8222-222222222233', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'nord-marrakech', 'Marrakech', 'active', 700, 'Mini-grossiste du Grossiste Nord', 'mini'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8', '22222222-2222-4222-8222-222222222234', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'nord-oujda', 'Oujda', 'active', 420, 'Mini-grossiste du Grossiste Nord', 'mini')
on conflict (id) do nothing;

insert into downline_tiers (parent_reseller_id, reseller_id, min_volume, unit_price_mad, label) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', null, 0, 12, 'Tarif mini'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', null, 3000, 10, 'Palier 3 000'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', null, 6000, 9, 'Palier 6 000'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', null, 0, 12, 'Tarif mini'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', null, 200, 11, 'Palier 200')
on conflict do nothing;

insert into volume_bonus_tiers (owner_reseller_id, min_volume, bonus_mad, label) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 0, 0, 'Moins de 1 000'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 1000, 80, 'Palier 1 000'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 3000, 250, 'Palier 3 000'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 6000, 600, 'Palier 6 000')
on conflict do nothing;

-- Current month: Nord 20 000 + 7 000 + 5 000 + 3 000 = 35 000.
insert into subscriptions (
  customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via
)
select
  null,
  v.reseller_id,
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'Client ' || v.prefix || ' ' || g,
  '06' || lpad((20000000 + g)::text, 8, '0'),
  v.prefix || '.' || v.period || '.' || g,
  'demo',
  'mock-' || v.prefix || '-' || v.period || '-' || g,
  case when g % 10 = 0 then 'expired' else 'active' end,
  case
    when v.period = 'cur' then (date_trunc('month', timezone('Africa/Casablanca', now())) + ((g % 20) || ' days')::interval + interval '9 hours') at time zone 'Africa/Casablanca'
    when v.period = 'm1' then (date_trunc('month', timezone('Africa/Casablanca', now())) - interval '1 month' + ((g % 20) || ' days')::interval + interval '9 hours') at time zone 'Africa/Casablanca'
    else (date_trunc('month', timezone('Africa/Casablanca', now())) - interval '2 month' + ((g % 20) || ' days')::interval + interval '9 hours') at time zone 'Africa/Casablanca'
  end,
  case
    when g % 10 = 0 then now() - interval '3 days'
    else now() + interval '18 days'
  end,
  1,
  'seed'
from (
  values
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'::uuid, 'gnord', 'cur', 20000),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'::uuid, 'gnord', 'm1', 16000),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'::uuid, 'gnord', 'm2', 14000),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'::uuid, 'mtanger', 'cur', 7000),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'::uuid, 'mtanger', 'm1', 4200),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'::uuid, 'mtanger', 'm2', 3100),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7'::uuid, 'mmarrak', 'cur', 5000),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7'::uuid, 'mmarrak', 'm1', 2800),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7'::uuid, 'mmarrak', 'm2', 2200),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid, 'moujda', 'cur', 3000),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid, 'moujda', 'm1', 1600),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid, 'moujda', 'm2', 1200)
) as v(reseller_id, prefix, period, n)
cross join lateral generate_series(1, v.n) as g
where not exists (
  select 1 from subscriptions s where s.line_username = v.prefix || '.' || v.period || '.1'
);

insert into sale_events (reseller_id, subscription_id, kind, units, sold_at)
select s.reseller_id, s.id, 'new', s.units, s.starts_at
from subscriptions s
where s.created_via = 'seed'
  and s.customer_user_id is null
  and s.line_username like any (array['gnord.%', 'mtanger.%', 'mmarrak.%', 'moujda.%'])
  and not exists (select 1 from sale_events e where e.subscription_id = s.id);

-- A few named lines that expire within the renewal window, with a phone number.
insert into subscriptions (
  customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via
)
select * from (values
  (null::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'::uuid, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'::uuid, 'Youssef Relance', '0677111001', 'relance.nord.1', 'demo', 'mock-relance-nord-1', 'active', now() - interval '27 days', now() + interval '2 days', 1, 'seed'),
  (null::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'::uuid, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'::uuid, 'Salma Relance', '0677111002', 'relance.tanger.1', 'demo', 'mock-relance-tanger-1', 'active', now() - interval '26 days', now() + interval '4 days', 1, 'seed'),
  (null::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'::uuid, 'Karim Relance', '0677111003', 'relance.casa.1', 'demo', 'mock-relance-casa-1', 'active', now() - interval '25 days', now() + interval '3 days', 1, 'seed'),
  (null::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'::uuid, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'::uuid, 'Nadia Relance', '0677111004', 'relance.casanord.1', 'demo', 'mock-relance-casanord-1', 'expired', now() - interval '34 days', now() - interval '2 days', 1, 'seed')
) as v(customer_user_id, reseller_id, plan_id, customer_name, customer_phone, line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via)
where not exists (select 1 from subscriptions s where s.line_username = v.line_username);

insert into sale_events (reseller_id, subscription_id, kind, units, sold_at)
select s.reseller_id, s.id, 'new', s.units, s.starts_at
from subscriptions s
where s.line_username like 'relance.%'
  and not exists (select 1 from sale_events e where e.subscription_id = s.id);

update subscriptions
set expires_at = now() + interval '3 days'
where created_via = 'seed'
  and status = 'active'
  and line_username like '%.cur.%'
  and expires_at > now() + interval '7 days'
  and (substring(line_username from '[0-9]+$'))::int % 23 = 0;

insert into payments (reseller_id, amount_mad, paid_at, method, note, recorded_by)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 60000, (timezone('Africa/Casablanca', now()))::date - 2, 'virement', 'Solde Fès', '11111111-1111-4111-8111-111111111111'
where not exists (select 1 from payments where note = 'Solde Fès');

insert into payments (reseller_id, amount_mad, paid_at, method, note, recorded_by)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', 20000, (timezone('Africa/Casablanca', now()))::date - 3, 'espèces', 'Acompte Tanger', '22222222-2222-4222-8222-222222222231'
where not exists (select 1 from payments where note = 'Acompte Tanger');

insert into credit_ledger (reseller_id, delta, reason, created_by)
select * from (values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'::uuid, 18000, 'Solde de crédits démo', '11111111-1111-4111-8111-111111111111'::uuid),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'::uuid, 900, 'Crédits reçus du grossiste', '22222222-2222-4222-8222-222222222231'::uuid),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7'::uuid, 700, 'Crédits reçus du grossiste', '22222222-2222-4222-8222-222222222231'::uuid),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid, 420, 'Crédits reçus du grossiste', '22222222-2222-4222-8222-222222222231'::uuid)
) as v(reseller_id, delta, reason, created_by)
where not exists (
  select 1 from credit_ledger c where c.reseller_id = v.reseller_id and c.reason = v.reason
);
