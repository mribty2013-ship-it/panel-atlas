-- Line health, watch errors, channel monitoring, customer reports.

create table if not exists channels (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  name text not null,
  status text not null default 'up' check (status in ('up', 'unstable', 'down')),
  affected integer not null default 0,
  detail text,
  updated_at timestamptz not null default now(),
  unique (tenant_id, name)
);

create table if not exists line_health (
  subscription_id uuid primary key references subscriptions(id),
  state text not null default 'active',
  reason text,
  since_at timestamptz not null default now(),
  channel_name text,
  connections integer not null default 0,
  banned_device boolean not null default false,
  banned_ip boolean not null default false,
  app_blocked boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists watch_incidents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  subscription_id uuid references subscriptions(id),
  reseller_id uuid references resellers(id),
  channel_name text,
  error_kind text not null,
  plain_reason text not null,
  suggested_fix text not null,
  server_side boolean not null default false,
  status text not null default 'open' check (status in ('open', 'escalated', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists customer_reports (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscriptions(id),
  reseller_id uuid not null references resellers(id),
  channel_name text,
  message text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

insert into channels (tenant_id, name, status, affected, detail)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001', 'beIN Sports 1', 'down', 18, 'Flux serveur interrompu'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001', 'beIN Sports 2', 'up', 0, 'Stable'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001', 'Arryadia', 'unstable', 4, 'Coupures intermittentes')
on conflict (tenant_id, name) do nothing;

insert into line_health (subscription_id, state, reason, since_at, channel_name, connections)
select s.id, 'active', 'Lecture en cours', now() - interval '20 minutes', 'beIN Sports 1', 1
from subscriptions s
where s.line_username = 'casa.client'
  and not exists (select 1 from line_health h where h.subscription_id = s.id);

insert into watch_incidents (
  tenant_id, subscription_id, reseller_id, channel_name, error_kind, plain_reason, suggested_fix, server_side, status
)
select
  s.tenant_id, s.id, s.reseller_id, 'beIN Sports 1', 'channel_down',
  'Le flux beIN Sports 1 s''est arrêté pendant que Client Casablanca regardait.',
  'Prévenir le client: panne serveur, pas un problème de sa ligne. Attendre le rétablissement.',
  true, 'open'
from subscriptions s
where s.line_username = 'casa.client'
  and not exists (
    select 1 from watch_incidents w where w.subscription_id = s.id and w.error_kind = 'channel_down'
  );

insert into line_health (subscription_id, state, reason, since_at, channel_name, connections)
select s.id, 'max_connections', 'Trop de connexions en même temps', now() - interval '35 minutes', 'Arryadia', 3
from subscriptions s
where s.line_username = 'relance.casa.1'
  and not exists (select 1 from line_health h where h.subscription_id = s.id);

insert into watch_incidents (
  tenant_id, subscription_id, reseller_id, channel_name, error_kind, plain_reason, suggested_fix, server_side, status
)
select
  s.tenant_id, s.id, s.reseller_id, 'Arryadia', 'max_connections',
  'Karim Relance a dépassé le nombre de connexions autorisées.',
  'Couper la connexion en trop, ou augmenter le maximum si le client a payé pour plus d''écrans.',
  false, 'escalated'
from subscriptions s
where s.line_username = 'relance.casa.1'
  and not exists (
    select 1 from watch_incidents w where w.subscription_id = s.id and w.error_kind = 'max_connections'
  );
