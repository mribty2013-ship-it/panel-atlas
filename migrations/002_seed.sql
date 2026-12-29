insert into users (id, login, password_hash, role, name, phone, status) values
  ('11111111-1111-4111-8111-111111111111', 'admin', '!', 'admin', 'Administration', '0600000000', 'active'),
  ('22222222-2222-4222-8222-222222222221', 'casa', '!', 'reseller', 'Grossiste Casablanca', '0611111111', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'rabat', '!', 'reseller', 'Grossiste Rabat', '0622222222', 'active'),
  ('22222222-2222-4222-8222-222222222223', 'fes', '!', 'reseller', 'Grossiste Fès', '0633333333', 'active'),
  ('22222222-2222-4222-8222-222222222224', 'souscasa', '!', 'reseller', 'Sous-revendeur Casa Nord', '0644444444', 'active'),
  ('33333333-3333-4333-8333-333333333331', 'client', '!', 'customer', 'Client Démo', '0655555555', 'active'),
  ('33333333-3333-4333-8333-333333333332', 'clientcasa', '!', 'customer', 'Client Casablanca', '0666666666', 'active');

insert into resellers (id, user_id, parent_reseller_id, code, city, status, credit_balance, notes) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '22222222-2222-4222-8222-222222222221', null, 'casa-atlas', 'Casablanca', 'active', 4800, 'Grossiste principal'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '22222222-2222-4222-8222-222222222222', null, 'rabat-atlas', 'Rabat', 'active', 900, null),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '22222222-2222-4222-8222-222222222223', null, 'fes-atlas', 'Fès', 'active', 6200, null),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', '22222222-2222-4222-8222-222222222224', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'casa-nord', 'Casablanca', 'active', 120, 'Sous-revendeur de Casablanca');

insert into plans (id, code, name_fr, name_ar, months, active, sort_order) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'm1', '1 mois', 'شهر واحد', 1, true, 1),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'm3', '3 mois', '3 أشهر', 3, true, 2),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'm6', '6 mois', '6 أشهر', 6, true, 3),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4', 'm12', '12 mois', '12 شهراً', 12, true, 4);

insert into price_tiers (reseller_id, min_volume, unit_price_mad, label) values
  (null, 0, 10, 'Tarif de base'),
  (null, 10000, 8, 'Palier 10 000'),
  (null, 20000, 6, 'Palier 20 000');

insert into bonus_rules (id, name, kind, threshold, reward_kind, reward_value, reseller_id, active) values
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'Volume 10 000', 'volume', 10000, 'percent', 2, null, true),
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'Taux actif 80 %', 'active_rate', 80, 'credits', 200, null, true);

insert into settings (key, value) values
  ('business_name', 'Panel Atlas'),
  ('adapter', 'mock'),
  ('panel_url', ''),
  ('panel_api_key', ''),
  ('currency', 'MAD'),
  ('sample_data', '1');

-- Login customers linked to real lines.
insert into subscriptions (
  id, customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via
) values
  (
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
    '33333333-3333-4333-8333-333333333331',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    'Client Démo', '0655555555', 'demo.client', 'sample', 'mock-demo-1',
    'active', now() - interval '10 days', now() + interval '20 days', 1, 'seed'
  ),
  (
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    '33333333-3333-4333-8333-333333333332',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
    'Client Casablanca', '0666666666', 'casa.client', 'sample', 'mock-demo-2',
    'active', now() - interval '40 days', now() + interval '140 days', 6, 'seed'
  );

insert into sale_events (reseller_id, subscription_id, kind, units, sold_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'new', 1, now() - interval '10 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'new', 6, now() - interval '40 days');

-- Bulk demo lines so monthly volumes cross the wholesale tiers.
-- Current month volumes (1-month lines): Casa 11200, Rabat 3800, Fès 20400, sous-revendeur 180.
insert into subscriptions (
  customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via
)
select
  null,
  v.reseller_id,
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'Client ' || v.prefix || ' ' || g,
  '06' || lpad((10000000 + g)::text, 8, '0'),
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
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid, 'casa', 'cur', 11200),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid, 'casa', 'm1', 9800),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid, 'casa', 'm2', 9100),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'::uuid, 'rabat', 'cur', 3800),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'::uuid, 'rabat', 'm1', 3500),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'::uuid, 'rabat', 'm2', 3200),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'::uuid, 'fes', 'cur', 20400),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'::uuid, 'fes', 'm1', 18800),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'::uuid, 'fes', 'm2', 17100),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'::uuid, 'nord', 'cur', 180),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'::uuid, 'nord', 'm1', 140),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'::uuid, 'nord', 'm2', 110)
) as v(reseller_id, prefix, period, n)
cross join lateral generate_series(1, v.n) as g;

insert into sale_events (reseller_id, subscription_id, kind, units, sold_at)
select reseller_id, id, 'new', units, starts_at
from subscriptions
where created_via = 'seed' and customer_user_id is null;

insert into payments (reseller_id, amount_mad, paid_at, method, note, recorded_by) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 40000, (timezone('Africa/Casablanca', now()))::date - 4, 'virement', 'Acompte décembre', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 70000, (timezone('Africa/Casablanca', now()))::date - 6, 'espèces', 'Paiement partiel', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 15000, (timezone('Africa/Casablanca', now()))::date - 12, 'virement', 'Règlement novembre', '11111111-1111-4111-8111-111111111111');

insert into credit_ledger (reseller_id, delta, reason, created_by) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 4800, 'Solde de crédits démo', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 900, 'Solde de crédits démo', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 6200, 'Solde de crédits démo', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 120, 'Solde de crédits démo', '11111111-1111-4111-8111-111111111111');
