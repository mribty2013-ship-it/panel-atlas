-- Private signup tokens and permanent customer ownership.

alter table resellers add column if not exists signup_token text;
alter table resellers add column if not exists signup_revoked boolean not null default false;

update resellers
set signup_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
where signup_token is null;

alter table resellers alter column signup_token set default (
  replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
alter table resellers alter column signup_token set not null;

create unique index if not exists resellers_signup_token_uidx on resellers (signup_token);

alter table subscriptions add column if not exists customer_email text;
alter table subscriptions add column if not exists device_fingerprint text;
alter table subscriptions add column if not exists owner_locked boolean not null default true;

create index if not exists subscriptions_phone_idx on subscriptions (customer_phone);
create index if not exists subscriptions_email_idx on subscriptions (customer_email);
create index if not exists subscriptions_device_idx on subscriptions (device_fingerprint);

create table if not exists ownership_flags (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  subscription_id uuid references subscriptions(id),
  owner_reseller_id uuid references resellers(id),
  attempted_reseller_id uuid references resellers(id),
  match_kind text not null,
  match_value text not null,
  status text not null default 'open' check (status in ('open', 'reviewed')),
  created_at timestamptz not null default now()
);

create or replace function guard_subscription_owner() returns trigger as $$
begin
  if new.reseller_id is distinct from old.reseller_id
     and coalesce(current_setting('panel.allow_transfer', true), '') <> '1' then
    raise exception 'customer owner is locked';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists subscriptions_owner_guard on subscriptions;
create trigger subscriptions_owner_guard
before update on subscriptions
for each row execute procedure guard_subscription_owner();
