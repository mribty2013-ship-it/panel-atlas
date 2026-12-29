-- MAC transfer stays off until the tenant admin turns it on.

insert into settings (key, value) values
  ('mac_transfer_enabled', '0')
on conflict (key) do nothing;

create table if not exists mac_transfer_grossiste (
  reseller_id uuid primary key references resellers(id),
  enabled boolean not null,
  updated_at timestamptz not null default now()
);
