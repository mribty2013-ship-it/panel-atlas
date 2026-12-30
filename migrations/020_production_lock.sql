-- Production lock for seeded demo accounts. The owner sets the super-admin password once.

alter table users add column if not exists must_setup boolean not null default false;

create table if not exists production_locks (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists admin_setup_attempts (
  id bigserial primary key,
  ip text not null default '',
  attempted_at timestamptz not null default now()
);
