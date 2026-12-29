-- Device MAC lines and yearly MAC transfer history.

alter table subscriptions add column if not exists device_mac text;
alter table subscriptions add column if not exists device_key text;
alter table subscriptions add column if not exists line_kind text not null default 'user';

create unique index if not exists subscriptions_active_mac_idx
  on subscriptions (device_mac)
  where device_mac is not null and status = 'active';

create table if not exists mac_transfers (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscriptions(id),
  tenant_id uuid references tenants(id),
  reseller_id uuid not null references resellers(id),
  old_mac text,
  new_mac text not null,
  remaining_seconds integer not null,
  actor_user_id uuid references users(id),
  override_reason text,
  created_at timestamptz not null default now()
);

create index if not exists mac_transfers_line_idx on mac_transfers (subscription_id, created_at desc);

create table if not exists mac_transfer_requests (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscriptions(id),
  tenant_id uuid references tenants(id),
  customer_user_id uuid references users(id),
  new_mac text not null,
  device_key text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid references users(id),
  decided_at timestamptz
);

create index if not exists mac_transfer_requests_status_idx on mac_transfer_requests (status, created_at desc);

insert into settings (key, value) values
  ('mac_transfer_yearly_limit', '1'),
  ('mac_transfer_cooldown_hours', '0')
on conflict (key) do nothing;

update subscriptions
set device_mac = '00:1A:79:C5:A0:01',
    device_key = null,
    line_kind = 'mac',
    device_label = 'MAC 00:1A:79:C5:A0:01'
where line_username = 'casa.client'
  and device_mac is null;
