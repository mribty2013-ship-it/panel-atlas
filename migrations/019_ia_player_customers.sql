-- Every demo customer is an IA Player device. Classic username lines stay off unless the admin enables them.

create table if not exists player_mac_claims (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  reseller_id uuid not null references resellers(id),
  mac text not null,
  customer_name text,
  customer_phone text,
  status text not null default 'open' check (status in ('open', 'activated', 'rejected')),
  created_at timestamptz not null default now(),
  unique (tenant_id, mac)
);

create index if not exists player_mac_claims_reseller_idx
  on player_mac_claims (reseller_id, status, created_at desc);

with numbered as (
  select id, row_number() over (order by id) as n
  from subscriptions
  where device_mac is null or device_mac = ''
)
update subscriptions s
set device_mac = upper(
      '02:' ||
      lpad(to_hex(((n.n / 16777216) % 256)::int), 2, '0') || ':' ||
      lpad(to_hex(((n.n / 65536) % 256)::int), 2, '0') || ':' ||
      lpad(to_hex(((n.n / 256) % 256)::int), 2, '0') || ':' ||
      lpad(to_hex((n.n % 256)::int), 2, '0') || ':' ||
      'A1'
    ),
    line_kind = 'mac',
    device_label = 'IA Player'
from numbered n
where s.id = n.id;

update subscriptions
set line_kind = 'mac',
    device_label = 'IA Player'
where device_mac is not null
  and device_mac <> '';

insert into player_devices (tenant_id, mac, device_key_hash, platform, app_version, status, subscription_id, last_seen_at)
select
  s.tenant_id,
  s.device_mac,
  '!',
  case substr(md5(s.id::text), 1, 1)
    when '0' then 'android'
    when '1' then 'android'
    when '2' then 'android'
    when '3' then 'android'
    when '4' then 'android_tv'
    when '5' then 'android_tv'
    when '6' then 'android_tv'
    when '7' then 'android_tv'
    when '8' then 'tizen'
    when '9' then 'tizen'
    when 'A' then 'tizen'
    when 'B' then 'tizen'
    when 'C' then 'webos'
    when 'D' then 'webos'
    when 'E' then 'webos'
    else 'webos'
  end,
  '2.9.5',
  'active',
  s.id,
  coalesce(s.last_activity_at, now())
from subscriptions s
where s.tenant_id is not null
  and s.device_mac is not null
on conflict (tenant_id, mac) do update
set subscription_id = coalesce(player_devices.subscription_id, excluded.subscription_id),
    status = case when player_devices.status = 'pending' then player_devices.status else excluded.status end,
    platform = case when player_devices.platform in ('web', 'simulator') then excluded.platform else player_devices.platform end,
    app_version = coalesce(player_devices.app_version, excluded.app_version);
