create table if not exists command_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  tenant_id uuid references tenants(id),
  kind text not null,
  payload jsonb not null,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists command_actions_user_idx on command_actions (user_id, created_at desc);
