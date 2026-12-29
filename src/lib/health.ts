import { sql } from "./db";
import { getConnector } from "./connectors";
import { audit } from "./audit";
import { flushReminders } from "./reminders";

const PLAIN: Record<string, { reason: string; fix: string; server: boolean }> = {
  expired: { reason: "La ligne a expiré.", fix: "Prolonger l'abonnement.", server: false },
  suspended: { reason: "La ligne est bloquée ou suspendue.", fix: "Débloquer la ligne.", server: false },
  banned_device: { reason: "L'appareil n'est pas autorisé.", fix: "Réinitialiser l'appareil.", server: false },
  banned_ip: { reason: "L'adresse IP est refusée.", fix: "Réinitialiser l'appareil et vérifier le réseau du client.", server: false },
  max_connections: { reason: "Trop de connexions en même temps.", fix: "Couper la connexion en trop.", server: false },
  app_blocked: { reason: "L'application est bloquée.", fix: "Débloquer la ligne et demander au client de rouvrir l'application.", server: false },
  channel_down: { reason: "La chaîne est coupée côté serveur.", fix: "Prévenir le client: panne serveur, pas sa ligne.", server: true },
  isp_dns: { reason: "Le fournisseur d'accès ou le DNS bloque le flux.", fix: "Demander au client de changer de DNS ou de réseau.", server: false },
  bad_credentials: { reason: "Identifiant ou mot de passe de ligne incorrect.", fix: "Renvoyer les identifiants au client.", server: false },
  active: { reason: "Ligne active.", fix: "", server: false },
};

const SAMPLE_LINES = [
  "casa.client",
  "relance.casa.1",
  "demo.client",
  "sante.casa.device",
  "sante.casa.ip",
  "sante.casa.app",
  "sante.casa.dns",
  "sante.casa.login",
  "sante.casa.expire",
  "sante.casa.block",
];

const WATCH_ERRORS = new Set([
  "banned_device",
  "banned_ip",
  "max_connections",
  "app_blocked",
  "channel_down",
  "isp_dns",
  "bad_credentials",
]);

export function explain(kind: string): { reason: string; fix: string; server: boolean } {
  return PLAIN[kind] ?? { reason: "Erreur de lecture.", fix: "Vérifier la ligne et contacter le client.", server: false };
}

const pollState = globalThis as unknown as {
  healthPoll?: Promise<void>;
  healthPollAt?: number;
  healthTimer?: ReturnType<typeof setInterval>;
};

export function startHealthPoller(): void {
  if (pollState.healthTimer) return;
  pollState.healthTimer = setInterval(() => {
    void pollAllTenants().catch(() => undefined);
  }, 120_000);
  pollState.healthTimer.unref?.();
  void pollAllTenants().catch(() => undefined);
}

export async function pollHealthIfDue(tenantId: string | null): Promise<void> {
  const now = Date.now();
  if (pollState.healthPollAt && now - pollState.healthPollAt < 45_000) return;
  await refreshHealth(tenantId);
}

async function pollAllTenants(): Promise<void> {
  const tenants = await sql<{ id: string }>("select id from tenants");
  if (tenants.length === 0) {
    await refreshHealth(null);
    return;
  }
  for (const tenant of tenants) await refreshHealth(tenant.id);
}

export async function refreshHealth(tenantId: string | null): Promise<void> {
  if (pollState.healthPoll) return pollState.healthPoll;
  pollState.healthPoll = runRefresh(tenantId).finally(() => {
    pollState.healthPoll = undefined;
    pollState.healthPollAt = Date.now();
  });
  return pollState.healthPoll;
}

async function runRefresh(tenantId: string | null): Promise<void> {
  if (!tenantId) return;
  const connector = await getConnector(tenantId);
  const streams = await connector.streamStatus();
  for (const stream of streams) {
    await sql(
      `insert into channels (tenant_id, name, status, affected, detail, updated_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (tenant_id, name) do update
         set status = excluded.status, affected = excluded.affected, detail = excluded.detail, updated_at = now()`,
      [tenantId, stream.name, stream.status, stream.affected, stream.detail],
    );
    if (stream.status === "down" || stream.status === "unstable") {
      await notifyChannelDown(tenantId, stream.name, stream.affected, stream.status);
    } else {
      await sql(
        `update watch_incidents set status = 'resolved', resolved_at = now()
         where error_kind = 'channel_down' and channel_name = $1 and status <> 'resolved'
           and ($2::uuid is null or tenant_id = $2)`,
        [stream.name, tenantId],
      );
    }
  }

  await sql(
    `insert into line_health (subscription_id, state, reason, since_at, channel_name, connections, updated_at)
     select s.id,
       case when s.status = 'suspended' then 'suspended' else 'expired' end,
       case when s.status = 'suspended' then 'La ligne est bloquée ou suspendue.' else 'La ligne a expiré.' end,
       case when s.status = 'suspended' then now() else s.expires_at end, null, 0, now()
     from subscriptions s
     where ($1::uuid is null or s.tenant_id = $1)
       and (s.status = 'suspended' or s.status = 'expired' or s.expires_at < now())
     on conflict (subscription_id) do update set
       state = excluded.state,
       reason = excluded.reason,
       since_at = case when line_health.state = excluded.state then line_health.since_at else now() end,
       connections = 0,
       updated_at = now()
     where line_health.state is distinct from excluded.state`,
    [tenantId],
  );

  const { readTenantSetting, writeTenantSetting } = await import("./tenant-settings");
  const cursor = await readTenantSetting(tenantId, "health_cursor");
  const lines = await sql<{
    id: string;
    reseller_id: string;
    tenant_id: string | null;
    server_line_id: string | null;
    status: string;
    expires_at: string;
    customer_name: string;
    max_connections: number;
    health_override: string | null;
    line_username: string;
  }>(
    `select id, reseller_id, tenant_id, server_line_id, status, expires_at::text, customer_name, max_connections, health_override, line_username
     from subscriptions
     where ($1::uuid is null or tenant_id = $1)
       and status = 'active'
       and expires_at >= now()
       and (
         line_username = any($2::text[])
         or last_activity_at > now() - interval '2 days'
         or id::text > $3
       )
     order by case when line_username = any($2::text[]) then 0 else 1 end, id
     limit 30`,
    [tenantId, SAMPLE_LINES, cursor],
  );

  for (const line of lines) {
    const activity = line.server_line_id
      ? await connector.lineActivity(line.server_line_id)
      : { state: "active", reason: "Ligne active.", channel: null, connections: 0, bannedDevice: false, bannedIp: false, appBlocked: false };
    let state = activity.state;
    let reason = activity.reason || explain(state).reason;
    if (activity.bannedDevice) state = "banned_device";
    else if (activity.bannedIp) state = "banned_ip";
    else if (activity.appBlocked) state = "app_blocked";
    else if (activity.connections > line.max_connections) state = "max_connections";
    if (state !== "active" && state !== activity.state) reason = explain(state).reason;
    let connections = activity.connections;
    const override = line.health_override;
    if (
      (override === "cleared" || override === "kick") && state === "max_connections"
      || (override === "cleared" || override === "reset") && (state === "banned_device" || state === "banned_ip" || state === "app_blocked")
    ) {
      state = "active";
      reason = "Correction appliquée.";
      connections = Math.min(connections, 1);
    }
    await sql(
      `insert into line_health (subscription_id, state, reason, since_at, channel_name, connections, banned_device, banned_ip, app_blocked, updated_at)
       values ($1, $2, $3, now(), $4, $5, $6, $7, $8, now())
       on conflict (subscription_id) do update set
         state = excluded.state,
         reason = excluded.reason,
         since_at = case when line_health.state = excluded.state then line_health.since_at else now() end,
         channel_name = excluded.channel_name,
         connections = excluded.connections,
         banned_device = excluded.banned_device,
         banned_ip = excluded.banned_ip,
         app_blocked = excluded.app_blocked,
         updated_at = now()`,
      [line.id, state, reason, activity.channel, connections, activity.bannedDevice, activity.bannedIp, activity.appBlocked],
    );
    if (WATCH_ERRORS.has(state)) {
      await openIncident(line, state, activity.channel);
    } else if (state === "active") {
      await sql(
        `update watch_incidents set status = 'resolved', resolved_at = now()
         where subscription_id = $1 and status <> 'resolved' and error_kind <> 'channel_down'`,
        [line.id],
      );
    }
  }

  const rotated = lines.filter((line) => !SAMPLE_LINES.includes(line.line_username));
  if (rotated.length > 0) {
    await writeTenantSetting(tenantId, "health_cursor", rotated[rotated.length - 1].id);
  } else if (cursor !== "") {
    await writeTenantSetting(tenantId, "health_cursor", "");
  }

  for (const stream of streams) {
    const counted = await sql<{ n: string }>(
      `select count(*)::text as n from line_health h
       join subscriptions s on s.id = h.subscription_id
       where h.channel_name = $1 and h.state = 'channel_down'
         and ($2::uuid is null or s.tenant_id = $2)`,
      [stream.name, tenantId],
    );
    const affected = Math.max(stream.affected, Number(counted[0]?.n ?? 0));
    await sql(
      `update channels set affected = $1, updated_at = now() where name = $2 and ($3::uuid is null or tenant_id = $3)`,
      [affected, stream.name, tenantId],
    );
  }

  await escalateOpen(tenantId);
  await flushReminders(tenantId).catch(() => undefined);
}

async function openIncident(
  line: { id: string; reseller_id: string; tenant_id: string | null; customer_name: string },
  kind: string,
  channel: string | null,
): Promise<void> {
  const existing = await sql(
    `select id from watch_incidents where subscription_id = $1 and error_kind = $2 and status <> 'resolved'`,
    [line.id, kind],
  );
  if (existing.length > 0) return;
  const info = explain(kind);
  const channelBit = channel ? ` Chaîne: ${channel}.` : "";
  await sql(
    `insert into watch_incidents (tenant_id, subscription_id, reseller_id, channel_name, error_kind, plain_reason, suggested_fix, server_side)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [line.tenant_id, line.id, line.reseller_id, channel, kind, `${line.customer_name}: ${info.reason}${channelBit}`, info.fix, info.server],
  );
  await notifySeller(line.reseller_id, line.customer_name, channel, info.reason, info.fix, info.server);
}

async function queueOutbound(tenantId: string | null, phone: string | null, telegram: string | null, body: string): Promise<void> {
  if (phone) {
    await sql(
      `insert into reminder_jobs (tenant_id, channel, recipient, template, body, status)
       values ($1, 'whatsapp', $2, 'health', $3, 'queued')`,
      [tenantId, phone, body],
    );
  }
  if (telegram) {
    await sql(
      `insert into reminder_jobs (tenant_id, channel, recipient, template, body, status)
       values ($1, 'telegram', $2, 'health', $3, 'queued')`,
      [tenantId, telegram, body],
    );
  }
}

async function notifySeller(
  resellerId: string,
  customer: string,
  channel: string | null,
  reason: string,
  fix: string,
  serverSide: boolean,
): Promise<void> {
  const seller = (
    await sql<{ user_id: string; phone: string | null; telegram_chat_id: string | null; tenant_id: string | null }>(
      `select r.user_id, u.phone, u.telegram_chat_id, r.tenant_id
       from resellers r
       join users u on u.id = r.user_id
       where r.id = $1`,
      [resellerId],
    )
  )[0];
  if (!seller) return;
  const body = `${customer}${channel ? ` · ${channel}` : ""}: ${reason} ${serverSide ? "Panne serveur, pas la ligne du client." : ""} Correction: ${fix}`.trim();
  await sql(
    `insert into notifications (user_id, kind, body, href, dedupe_key)
     values ($1, 'health', $2, '/reseller/sante', $3)
     on conflict (user_id, dedupe_key) do nothing`,
    [seller.user_id, body, `health:${resellerId}:${customer}:${reason}`],
  );
  await queueOutbound(seller.tenant_id, seller.phone, seller.telegram_chat_id, body);
}

export async function notifyReport(input: {
  resellerId: string;
  customer: string;
  username: string;
  status: string;
  expiresAt: string;
  channel: string | null;
  message: string;
}): Promise<void> {
  const seller = (
    await sql<{ user_id: string; phone: string | null; telegram_chat_id: string | null; tenant_id: string | null }>(
      `select r.user_id, u.phone, u.telegram_chat_id, r.tenant_id
       from resellers r join users u on u.id = r.user_id where r.id = $1`,
      [input.resellerId],
    )
  )[0];
  if (!seller) return;
  const body = `${input.customer} signale un problème${input.channel ? ` sur ${input.channel}` : ""}: ${input.message}. Ligne ${input.username}, statut ${input.status}, expire le ${input.expiresAt.slice(0, 10)}.`;
  await sql(
    `insert into notifications (user_id, kind, body, href, dedupe_key)
     values ($1, 'report', $2, '/reseller/sante', $3)
     on conflict (user_id, dedupe_key) do nothing`,
    [seller.user_id, body, `report:${input.username}:${Date.now()}`],
  );
  await queueOutbound(seller.tenant_id, seller.phone, seller.telegram_chat_id, body);
}

async function notifyChannelDown(tenantId: string | null, channel: string, affected: number, status: string): Promise<void> {
  const sellers = await sql<{ user_id: string; phone: string | null; telegram_chat_id: string | null; id: string; tenant_id: string | null }>(
    `select r.id, r.user_id, r.tenant_id, u.phone, u.telegram_chat_id
     from resellers r join users u on u.id = r.user_id
     where ($1::uuid is null or r.tenant_id = $1)`,
    [tenantId],
  );
  const label = status === "down" ? "coupée" : "instable";
  const body = `${channel} est ${label} côté serveur. ${affected} clients touchés. Ce n'est pas un problème de la ligne du client.`;
  for (const seller of sellers) {
    const inserted = await sql<{ id: string }>(
      `insert into notifications (user_id, kind, body, href, dedupe_key)
       values ($1, 'channel', $2, '/reseller/sante', $3)
       on conflict (user_id, dedupe_key) do nothing
       returning id`,
      [seller.user_id, body, `channel:${channel}:${status}`],
    );
    if (inserted.length > 0) await queueOutbound(seller.tenant_id, seller.phone, seller.telegram_chat_id, body);
  }
  const admins = await sql<{ id: string; phone: string | null; telegram_chat_id: string | null; tenant_id: string | null }>(
    `select id, phone, telegram_chat_id, tenant_id from users
     where role = 'admin' and is_platform = false and ($1::uuid is null or tenant_id = $1)`,
    [tenantId],
  );
  for (const admin of admins) {
    const inserted = await sql<{ id: string }>(
      `insert into notifications (user_id, kind, body, href, dedupe_key)
       values ($1, 'channel', $2, '/admin/chaines', $3)
       on conflict (user_id, dedupe_key) do nothing
       returning id`,
      [admin.id, body, `channel:${channel}:${status}`],
    );
    if (inserted.length > 0) await queueOutbound(admin.tenant_id, admin.phone, admin.telegram_chat_id, body);
  }
}

async function escalateOpen(tenantId: string | null): Promise<void> {
  const rows = await sql<{ id: string; reseller_id: string; plain_reason: string; suggested_fix: string; tenant_id: string | null }>(
    `select id, reseller_id, plain_reason, suggested_fix, tenant_id from watch_incidents
     where status = 'open' and created_at < now() - interval '30 minutes'
       and ($1::uuid is null or tenant_id = $1)`,
    [tenantId],
  );
  for (const row of rows) {
    await sql("update watch_incidents set status = 'escalated' where id = $1", [row.id]);
    const parent = (
      await sql<{ user_id: string | null; admin_id: string | null; phone: string | null; telegram_chat_id: string | null }>(
        `select pu.id as user_id, a.id as admin_id,
                coalesce(pu.phone, a.phone) as phone,
                coalesce(pu.telegram_chat_id, a.telegram_chat_id) as telegram_chat_id
         from resellers r
         left join resellers p on p.id = r.parent_reseller_id
         left join users pu on pu.id = p.user_id
         left join users a on a.role = 'admin' and a.is_platform = false and a.tenant_id = r.tenant_id
         where r.id = $1
         limit 1`,
        [row.reseller_id],
      )
    )[0];
    const target = parent?.user_id ?? parent?.admin_id;
    if (!target) continue;
    const body = `Non résolu: ${row.plain_reason} ${row.suggested_fix}`;
    await sql(
      `insert into notifications (user_id, kind, body, href, dedupe_key)
       values ($1, 'health', $2, $3, $4)
       on conflict (user_id, dedupe_key) do nothing`,
      [target, body, parent?.user_id ? "/reseller/sante" : "/admin/chaines", `escalate:${row.id}`],
    );
    await queueOutbound(row.tenant_id, parent?.phone ?? null, parent?.telegram_chat_id ?? null, body);
  }
}

export async function applyFix(subscriptionId: string, action: string, actorUserId: string): Promise<void> {
  const line = (
    await sql<{ server_line_id: string | null; status: string; tenant_id: string | null }>(
      "select server_line_id, status, tenant_id from subscriptions where id = $1",
      [subscriptionId],
    )
  )[0];
  if (!line) throw new Error("Ligne introuvable");
  const connector = await getConnector(line.tenant_id);
  if (action === "unblock") {
    await sql("update subscriptions set status = 'active', health_override = null where id = $1 and status = 'suspended'", [subscriptionId]);
    if (line.server_line_id) await connector.setLineEnabled(line.server_line_id, true).catch(() => undefined);
    await sql(
      `update line_health set state = 'active', reason = 'Ligne débloquée', since_at = now(), updated_at = now() where subscription_id = $1`,
      [subscriptionId],
    );
  } else if (action === "reset") {
    await sql("update subscriptions set device_label = 'Appareil réinitialisé', health_override = 'reset' where id = $1", [subscriptionId]);
    if (line.server_line_id) await connector.resetDevice(line.server_line_id);
    await sql(
      `update line_health set state = 'active', reason = 'Appareil réinitialisé', banned_device = false, banned_ip = false, app_blocked = false, updated_at = now() where subscription_id = $1`,
      [subscriptionId],
    );
  } else if (action === "kick") {
    if (line.server_line_id) await connector.kickExtra(line.server_line_id);
    await sql("update subscriptions set health_override = 'kick' where id = $1", [subscriptionId]);
    await sql(
      `update line_health set connections = 1, state = 'active', reason = 'Connexion en trop coupée', since_at = now(), updated_at = now() where subscription_id = $1`,
      [subscriptionId],
    );
  } else if (action === "extend") {
    await sql(
      `update line_health set state = 'active', reason = 'Abonnement prolongé', since_at = now(), updated_at = now() where subscription_id = $1`,
      [subscriptionId],
    );
    await sql("update subscriptions set health_override = null where id = $1", [subscriptionId]);
  }
  await sql(
    "update watch_incidents set status = 'resolved', resolved_at = now() where subscription_id = $1 and status <> 'resolved'",
    [subscriptionId],
  );
  await audit(actorUserId, "line_fix", `Correction ${action}`, "subscription", subscriptionId);
}
