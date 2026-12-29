import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { normalizeMac } from "./mac";
import { readTenantSetting } from "./tenant-settings";

export type DeviceState = "pending" | "active" | "expired" | "suspended" | "transferred" | "unknown";

export type DeviceStatus = {
  state: DeviceState;
  mac: string;
  expiresAt: string | null;
  message: string;
  contact: { name: string | null; phone: string | null; whatsapp: string | null };
};

export type DeviceAccess = {
  mode: "mock" | "xtream";
  expiresAt: string;
  playlistUrl: string;
  xtream: { baseUrl: string; username: string; password: string } | null;
};

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function whatsappLink(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("0") ? `212${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

export async function tenantByPlayerCode(code: string): Promise<{ id: string; name: string; player_code: string } | null> {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,32}$/.test(clean)) return null;
  return (
    await sql<{ id: string; name: string; player_code: string }>(
      "select id, name, player_code from tenants where player_code = $1 and status in ('trial', 'active')",
      [clean],
    )
  )[0] ?? null;
}

export async function registerPlayerDevice(input: {
  tenantId: string;
  mac: string;
  deviceKey: string;
  platform: string;
  appVersion: string;
}): Promise<{ ok: true; token: string; state: DeviceState } | { ok: false; error: string }> {
  const mac = normalizeMac(input.mac);
  const key = input.deviceKey.trim();
  if (!mac || key.length < 4 || key.length > 64) return { ok: false, error: "Appareil invalide." };
  const token = randomBytes(24).toString("hex");
  const existing = (
    await sql<{ id: string; device_key_hash: string; status: string }>(
      "select id, device_key_hash, status from player_devices where tenant_id = $1 and mac = $2",
      [input.tenantId, mac],
    )
  )[0];
  if (existing) {
    if (!verifyPassword(key, existing.device_key_hash)) return { ok: false, error: "Clé appareil incorrecte." };
    await sql(
      `update player_devices
       set last_seen_at = now(), platform = $2, app_version = $3, device_token_hash = $4
       where id = $1`,
      [existing.id, input.platform.slice(0, 24) || "android", input.appVersion.slice(0, 32), tokenHash(token)],
    );
    const state: DeviceState =
      existing.status === "active" ? "active" : existing.status === "transferred" || existing.status === "revoked" ? "transferred" : "pending";
    return { ok: true, token, state };
  }
  await sql(
    `insert into player_devices (tenant_id, mac, device_key_hash, platform, app_version, device_token_hash, status)
     values ($1, $2, $3, $4, $5, $6, 'pending')`,
    [input.tenantId, mac, hashPassword(key), input.platform.slice(0, 24) || "android", input.appVersion.slice(0, 32), tokenHash(token)],
  );
  return { ok: true, token, state: "pending" };
}

export async function deviceByToken(tenantId: string, token: string) {
  if (!token) return null;
  const row = (
    await sql<{
      id: string;
      tenant_id: string;
      mac: string;
      status: string;
      subscription_id: string | null;
    }>(
      `select id, tenant_id, mac, status, subscription_id
       from player_devices where tenant_id = $1 and device_token_hash = $2`,
      [tenantId, tokenHash(token)],
    )
  )[0];
  if (!row) return null;
  await sql("update player_devices set last_seen_at = now() where id = $1", [row.id]);
  return row;
}

async function lineFor(subscriptionId: string) {
  return (
    await sql<{
      id: string;
      status: string;
      expires_at: string;
      device_mac: string | null;
      line_username: string;
      line_password: string;
      reseller_id: string;
      customer_name: string;
      reseller_name: string;
      reseller_phone: string | null;
      tenant_whatsapp: string | null;
      tenant_id: string | null;
    }>(
      `select s.id, s.status, s.expires_at::text, s.device_mac, s.line_username, s.line_password,
              s.reseller_id, s.customer_name, s.tenant_id,
              u.name as reseller_name, u.phone as reseller_phone, t.contact_whatsapp as tenant_whatsapp
       from subscriptions s
       join resellers r on r.id = s.reseller_id
       join users u on u.id = r.user_id
       left join tenants t on t.id = s.tenant_id
       where s.id = $1`,
      [subscriptionId],
    )
  )[0];
}

export async function deviceStatus(tenantId: string, token: string): Promise<DeviceStatus | null> {
  const device = await deviceByToken(tenantId, token);
  if (!device) return null;
  const empty = { name: null, phone: null, whatsapp: null };
  if (device.status === "transferred" || device.status === "revoked") {
    const line = device.subscription_id ? await lineFor(device.subscription_id) : null;
    return {
      state: "transferred",
      mac: device.mac,
      expiresAt: line?.expires_at ?? null,
      message: "Cet appareil n'est plus lié à l'abonnement.",
      contact: {
        name: line?.reseller_name ?? null,
        phone: line?.reseller_phone ?? line?.tenant_whatsapp ?? null,
        whatsapp: whatsappLink(line?.reseller_phone || line?.tenant_whatsapp || null),
      },
    };
  }
  if (!device.subscription_id || device.status === "pending") {
    return { state: "pending", mac: device.mac, expiresAt: null, message: "En attente d'activation.", contact: empty };
  }
  const line = await lineFor(device.subscription_id);
  const contact = {
    name: line?.reseller_name ?? null,
    phone: line?.reseller_phone ?? line?.tenant_whatsapp ?? null,
    whatsapp: whatsappLink(line?.reseller_phone || line?.tenant_whatsapp || null),
  };
  if (!line || line.device_mac !== device.mac) {
    return {
      state: "transferred",
      mac: device.mac,
      expiresAt: line?.expires_at ?? null,
      message: "Cet appareil n'est plus lié à l'abonnement.",
      contact,
    };
  }
  if (line.status === "suspended" || line.status === "disabled") {
    return { state: "suspended", mac: device.mac, expiresAt: line.expires_at, message: "Ligne suspendue. Contactez votre revendeur.", contact };
  }
  if (line.status !== "active" || new Date(line.expires_at).getTime() <= Date.now()) {
    return { state: "expired", mac: device.mac, expiresAt: line.expires_at, message: "Abonnement expiré. Contactez votre revendeur.", contact };
  }
  return {
    state: "active",
    mac: device.mac,
    expiresAt: line.expires_at,
    message: `Actif jusqu'au ${line.expires_at.slice(0, 10)}.`,
    contact,
  };
}

export async function deviceAccess(tenantId: string, token: string, requestOrigin: string): Promise<DeviceAccess | null> {
  const status = await deviceStatus(tenantId, token);
  if (!status || status.state !== "active") return null;
  const device = await deviceByToken(tenantId, token);
  if (!device?.subscription_id) return null;
  const line = await lineFor(device.subscription_id);
  if (!line) return null;
  const adapter = (await readTenantSetting(tenantId, "adapter")) || "mock";
  if (adapter === "xtream") {
    const panel = await readTenantSetting(tenantId, "panel_url");
    let baseUrl = "";
    try {
      baseUrl = new URL(panel).origin;
    } catch {
      baseUrl = "";
    }
    if (!baseUrl) return null;
    return {
      mode: "xtream",
      expiresAt: line.expires_at,
      playlistUrl: `${baseUrl}/get.php?username=${encodeURIComponent(line.line_username)}&password=${encodeURIComponent(line.line_password)}&type=m3u_plus`,
      xtream: { baseUrl, username: line.line_username, password: line.line_password },
    };
  }
  return {
    mode: "mock",
    expiresAt: line.expires_at,
    playlistUrl: `${requestOrigin}/api/v1/device/playlist`,
    xtream: null,
  };
}

export async function deviceLine(tenantId: string, token: string) {
  const status = await deviceStatus(tenantId, token);
  if (!status || status.state !== "active") return null;
  const device = await deviceByToken(tenantId, token);
  if (!device?.subscription_id) return null;
  return lineFor(device.subscription_id);
}

export async function lookupPendingDevice(tenantId: string, macRaw: string, key: string) {
  const mac = normalizeMac(macRaw);
  if (!mac) return null;
  const row = (
    await sql<{ id: string; mac: string; device_key_hash: string; status: string; platform: string; last_seen_at: string }>(
      `select id, mac, device_key_hash, status, platform, last_seen_at::text
       from player_devices where tenant_id = $1 and mac = $2`,
      [tenantId, mac],
    )
  )[0];
  if (!row || !verifyPassword(key.trim(), row.device_key_hash)) return null;
  return row;
}

export async function bindPlayerDevice(tenantId: string | null, mac: string, subscriptionId: string): Promise<void> {
  if (!tenantId) return;
  await sql(
    `update player_devices
     set subscription_id = $3, status = 'active', last_seen_at = now()
     where tenant_id = $1 and mac = $2`,
    [tenantId, mac, subscriptionId],
  );
}

export async function releasePlayerMac(tenantId: string | null, mac: string | null): Promise<void> {
  if (!tenantId || !mac) return;
  await sql(
    `update player_devices
     set status = 'transferred', device_token_hash = null
     where tenant_id = $1 and mac = $2`,
    [tenantId, mac],
  );
}
