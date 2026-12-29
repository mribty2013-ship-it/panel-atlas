-- Remet les erreurs d'exemple visibles après une correction de démonstration.

update subscriptions
set health_override = null
where line_username in ('casa.client', 'relance.casa.1', 'sante.casa.device', 'sante.casa.ip', 'sante.casa.app');

update line_health
set state = 'max_connections',
    reason = 'Trop de connexions en même temps.',
    channel_name = 'Arryadia',
    connections = 3,
    since_at = now() - interval '35 minutes',
    updated_at = now()
where subscription_id = (select id from subscriptions where line_username = 'relance.casa.1');

update watch_incidents
set status = 'open', resolved_at = null
where error_kind = 'max_connections'
  and subscription_id = (select id from subscriptions where line_username = 'relance.casa.1');
