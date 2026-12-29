-- Health polling cursor, Telegram chat id, and extra sample line errors.

alter table users add column if not exists telegram_chat_id text;

update users set telegram_chat_id = 'demo-admin' where login = 'admin' and telegram_chat_id is null;
update users set telegram_chat_id = 'demo-casa' where login = 'casa' and telegram_chat_id is null;
update users set telegram_chat_id = 'demo-souscasa' where login = 'souscasa' and telegram_chat_id is null;

insert into settings (key, value)
values ('health_cursor', '')
on conflict (key) do nothing;

insert into subscriptions (
  reseller_id, plan_id, customer_name, customer_phone,
  line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via, max_connections, tenant_id
)
select
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  v.customer_name,
  v.phone,
  v.username,
  'demo',
  'mock-' || v.username,
  v.status,
  now() - interval '12 days',
  case when v.status = 'expired' then now() - interval '1 day' else now() + interval '18 days' end,
  1,
  'seed',
  1,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001'
from (
  values
    ('Samira Appareil', '0677200001', 'sante.casa.device', 'active'),
    ('Yassine IP', '0677200002', 'sante.casa.ip', 'active'),
    ('Omar Appli', '0677200003', 'sante.casa.app', 'active'),
    ('Salma DNS', '0677200004', 'sante.casa.dns', 'active'),
    ('Mehdi Identifiants', '0677200005', 'sante.casa.login', 'active'),
    ('Lina Expiree', '0677200006', 'sante.casa.expire', 'expired'),
    ('Hicham Suspendu', '0677200007', 'sante.casa.block', 'suspended')
) as v(customer_name, phone, username, status)
where not exists (select 1 from subscriptions s where s.line_username = v.username);

insert into line_health (subscription_id, state, reason, since_at, channel_name, connections, banned_device, banned_ip, app_blocked)
select s.id, v.state, v.reason, now() - interval '50 minutes', v.channel, v.connections, v.banned_device, v.banned_ip, v.app_blocked
from subscriptions s
join (
  values
    ('sante.casa.device', 'banned_device', 'L''appareil n''est pas autorisé.', 'beIN Sports 2', 1, true, false, false),
    ('sante.casa.ip', 'banned_ip', 'L''adresse IP est refusée.', 'Arryadia', 1, false, true, false),
    ('sante.casa.app', 'app_blocked', 'L''application est bloquée.', 'beIN Sports 2', 0, false, false, true),
    ('sante.casa.dns', 'isp_dns', 'Le fournisseur d''accès ou le DNS bloque le flux.', 'beIN Sports 1', 1, false, false, false),
    ('sante.casa.login', 'bad_credentials', 'Identifiant ou mot de passe de ligne incorrect.', null, 0, false, false, false),
    ('sante.casa.expire', 'expired', 'La ligne a expiré.', null, 0, false, false, false),
    ('sante.casa.block', 'suspended', 'La ligne est bloquée ou suspendue.', null, 0, false, false, false)
) as v(username, state, reason, channel, connections, banned_device, banned_ip, app_blocked)
  on s.line_username = v.username
where not exists (select 1 from line_health h where h.subscription_id = s.id);

create index if not exists line_health_state_idx on line_health (state);
create index if not exists watch_incidents_status_idx on watch_incidents (status, created_at);
