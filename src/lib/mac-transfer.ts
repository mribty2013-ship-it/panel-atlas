import { sql } from "./db";
import { audit } from "./audit";
import { getConnector, type IptvConnector } from "./connectors";
import { addMonths, formatDay, normalizeMac, remainingTime } from "./mac";
import { tenantSettingNumber } from "./tenant-settings";
import { bindPlayerDevice, releasePlayerMac } from "./player";

export type QueryFn = <T>(text: string, params?: unknown[]) => Promise<T[]>;

export type TransferActor = {
  userId: string;
  role: string;
  isAdmin: boolean;
};

export type TransferResult = {
  oldMac: string | null;
  newMac: string;
  remainingLabel: string;
  expiresAt: string;
};

export class MacTransferError extends Error {
  constructor(message: string) {
    super(message);
  }
}

type LineRow = {
  id: string;
  reseller_id: string;
  tenant_id: string | null;
  status: string;
  expires_at: string;
  max_connections: number;
  plan_id: string;
  device_mac: string | null;
  device_key: string | null;
  server_line_id: string | null;
  credit_balance: number;
};

export async function yearlyLimit(tenantId: string | null): Promise<number> {
  const value = await tenantSettingNumber(tenantId, "mac_transfer_yearly_limit", 1);
  return Math.max(1, Math.floor(value));
}

export async function cooldownHours(tenantId: string | null): Promise<number> {
  return Math.max(0, Math.floor(await tenantSettingNumber(tenantId, "mac_transfer_cooldown_hours", 0)));
}

export async function transferWindow(
  subscriptionId: string,
  tenantId: string | null,
  query: QueryFn = sql,
  limitOverride?: number,
): Promise<{
  used: number;
  limit: number;
  lastAt: Date | null;
  nextAt: Date | null;
  blocked: boolean;
  message: string | null;
}> {
  const limit = limitOverride ?? (await yearlyLimit(tenantId));
  const rows = await query<{ created_at: string }>(
    `select created_at::text
     from mac_transfers
     where subscription_id = $1 and created_at > now() - interval '12 months'
     order by created_at desc`,
    [subscriptionId],
  );
  const lastAt = rows[0] ? new Date(rows[0].created_at) : null;
  const nextAt = lastAt ? addMonths(lastAt, 12) : null;
  const blocked = rows.length >= limit;
  const message =
    blocked && lastAt && nextAt
      ? `Dernier transfert le ${formatDay(lastAt)}. Prochain transfert possible le ${formatDay(nextAt)}.`
      : null;
  return { used: rows.length, limit, lastAt, nextAt, blocked, message };
}

async function loadLine(subscriptionId: string, query: QueryFn): Promise<LineRow> {
  const row = (
    await query<LineRow>(
      `select s.id, s.reseller_id, s.tenant_id, s.status, s.expires_at::text, s.max_connections, s.plan_id,
              s.device_mac, s.device_key, s.server_line_id, r.credit_balance
       from subscriptions s
       join resellers r on r.id = s.reseller_id
       where s.id = $1`,
      [subscriptionId],
    )
  )[0];
  if (!row) throw new MacTransferError("Ligne introuvable");
  return row;
}

export async function transferMacLine(input: {
  subscriptionId: string;
  newMac: string;
  deviceKey?: string | null;
  actor: TransferActor;
  overrideReason?: string | null;
  exceptionApproved?: boolean;
  query?: QueryFn;
  connector?: IptvConnector;
  limit?: number;
  cooldownHours?: number;
}): Promise<TransferResult> {
  const query = input.query ?? sql;
  const newMac = normalizeMac(input.newMac);
  if (!newMac) throw new MacTransferError("MAC invalide. Format attendu : XX:XX:XX:XX:XX:XX.");
  const line = await loadLine(input.subscriptionId, query);
  if (line.status !== "active") throw new MacTransferError("Seule une ligne active peut changer de MAC.");
  const expires = new Date(line.expires_at);
  const remaining = remainingTime(expires);
  if (remaining.seconds <= 0) throw new MacTransferError("La ligne n'a plus de temps restant.");
  if (line.device_mac === newMac) throw new MacTransferError("Ce MAC est déjà celui de la ligne.");

  const taken = (
    await query<{ id: string; reseller_id: string; owner: string }>(
      `select s.id, s.reseller_id, u.name as owner
       from subscriptions s
       join resellers r on r.id = s.reseller_id
       join users u on u.id = r.user_id
       where s.device_mac = $1 and s.status = 'active' and s.id <> $2
       limit 1`,
      [newMac, line.id],
    )
  )[0];
  if (taken) {
    throw new MacTransferError(
      taken.reseller_id === line.reseller_id
        ? "Ce MAC est déjà actif sur une autre ligne."
        : `Ce MAC est déjà actif chez ${taken.owner}.`,
    );
  }

  const firstBind = !line.device_mac;
  const window = await transferWindow(line.id, line.tenant_id, query, input.limit);
  const reason = (input.overrideReason ?? "").trim();
  if (!firstBind && window.blocked && !input.exceptionApproved) {
    throw new MacTransferError(window.message ?? "Limite de transfert atteinte.");
  }
  if (!firstBind && window.blocked && input.exceptionApproved && reason.length < 8) {
    throw new MacTransferError("Le motif de l'exception est obligatoire.");
  }

  if (!firstBind && !input.actor.isAdmin) {
    const hours = input.cooldownHours ?? (await cooldownHours(line.tenant_id));
    if (hours > 0 && window.lastAt && Date.now() - window.lastAt.getTime() < hours * 3600_000) {
      throw new MacTransferError(`Un délai de ${hours} h est requis entre deux transferts.`);
    }
  }

  const connector = input.connector ?? (await getConnector(line.tenant_id));
  const lineId = line.server_line_id ?? line.id;
  if (line.device_mac) {
    await connector.disableMac(lineId, line.device_mac);
  }
  await connector.bindMac(lineId, newMac, input.deviceKey?.trim() || line.device_key, expires, line.max_connections);

  await query(
    `update subscriptions
     set device_mac = $1, device_key = $2, line_kind = 'mac', device_label = $3
     where id = $4`,
    [newMac, input.deviceKey?.trim() || line.device_key, `MAC ${newMac}`, line.id],
  );

  if (!firstBind) {
    await query(
      `insert into mac_transfers (
         subscription_id, tenant_id, reseller_id, old_mac, new_mac, remaining_seconds, actor_user_id, override_reason
       ) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [line.id, line.tenant_id, line.reseller_id, line.device_mac, newMac, remaining.seconds, input.actor.userId, reason || null],
    );
  }

  if (!input.query) {
    if (!firstBind) await releasePlayerMac(line.tenant_id, line.device_mac);
    await bindPlayerDevice(line.tenant_id, newMac, line.id);
    const detail = firstBind
      ? `MAC lié ${newMac}, reste ${remaining.label}`
      : `MAC ${line.device_mac} → ${newMac}, reste ${remaining.label}${reason ? `, exception: ${reason}` : ""}`;
    await audit(input.actor.userId, firstBind ? "mac_bind" : "mac_transfer", detail, "subscription", line.id);
  }

  return {
    oldMac: line.device_mac,
    newMac,
    remainingLabel: remaining.label,
    expiresAt: expires.toISOString(),
  };
}
