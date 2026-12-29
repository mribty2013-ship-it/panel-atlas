-- Per-tenant panel settings, prices, and bonus rules.

create table if not exists tenant_settings (
  tenant_id uuid not null references tenants(id),
  key text not null,
  value text not null,
  primary key (tenant_id, key)
);

alter table price_tiers add column if not exists tenant_id uuid references tenants(id);
alter table bonus_rules add column if not exists tenant_id uuid references tenants(id);
alter table volume_bonus_tiers add column if not exists tenant_id uuid references tenants(id);

update price_tiers set tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001' where tenant_id is null;
update bonus_rules set tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001' where tenant_id is null;
update volume_bonus_tiers set tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001' where tenant_id is null;

drop index if exists price_tiers_scope_volume;
create unique index if not exists price_tiers_tenant_scope_volume
  on price_tiers (
    coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'),
    coalesce(reseller_id, '00000000-0000-0000-0000-000000000000'),
    min_volume
  );

drop index if exists volume_bonus_tiers_scope;
create unique index if not exists volume_bonus_tiers_tenant_scope
  on volume_bonus_tiers (
    coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'),
    coalesce(owner_reseller_id, '00000000-0000-0000-0000-000000000000'),
    min_volume
  );

insert into price_tiers (reseller_id, min_volume, unit_price_mad, label, tenant_id)
select null, v.min_volume, v.unit_price_mad, v.label, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002'
from (values (0, 10, 'Tarif de base'), (10000, 8, 'Palier 10 000'), (20000, 6, 'Palier 20 000')) as v(min_volume, unit_price_mad, label)
where not exists (
  select 1 from price_tiers p
  where p.tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002' and p.reseller_id is null and p.min_volume = v.min_volume
);
