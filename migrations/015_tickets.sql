-- Upward tickets: MAC exceptions, credit issues, and other problems.

insert into settings (key, value) values
  ('mac_exception_per_1000', '1')
on conflict (key) do nothing;

create table if not exists tickets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id),
  kind text not null check (kind in ('mac_exception', 'credit', 'problem')),
  status text not null default 'ouvert' check (status in ('ouvert', 'approuve', 'refuse', 'escalade')),
  opener_user_id uuid not null references users(id),
  opener_reseller_id uuid references resellers(id),
  assignee_reseller_id uuid references resellers(id),
  subscription_id uuid references subscriptions(id),
  old_mac text,
  new_mac text,
  device_key text,
  reason text not null,
  created_at timestamptz not null default now(),
  decided_by uuid references users(id),
  decided_at timestamptz
);

create index if not exists tickets_status_idx on tickets (tenant_id, status, created_at desc);
create index if not exists tickets_assignee_idx on tickets (assignee_reseller_id, status);

create table if not exists ticket_comments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets(id),
  author_user_id uuid not null references users(id),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists ticket_comments_ticket_idx on ticket_comments (ticket_id, created_at);
