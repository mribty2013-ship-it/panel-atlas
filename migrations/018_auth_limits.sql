-- Limit password and second-factor guessing without changing stored accounts.

alter table login_attempts add column if not exists ip text not null default '';

create index if not exists login_attempts_login_ip_idx
  on login_attempts (login, ip, attempted_at);

alter table login_challenges add column if not exists attempts integer not null default 0;
