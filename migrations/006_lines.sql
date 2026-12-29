alter table subscriptions add column if not exists last_activity_at timestamptz;
alter table subscriptions add column if not exists device_label text;
alter table resellers add column if not exists access_until date;

update subscriptions
set last_activity_at = coalesce(last_activity_at, starts_at),
    device_label = coalesce(device_label, 'Appareil principal')
where last_activity_at is null or device_label is null;
