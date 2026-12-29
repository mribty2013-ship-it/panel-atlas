import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
export type LineInput = {
  username: string;
  password: string;
  months: number;
  expiresAt: Date;
  maxConnections: number;
};

export type CreatedLine = {
  lineId: string;
  username: string;
  password: string;
};

export interface IptvConnector {
  id: string;
  createLine(input: LineInput): Promise<CreatedLine>;
  renewLine(lineId: string, expiresAt: Date): Promise<void>;
  setLineEnabled(lineId: string, enabled: boolean): Promise<void>;
  setMaxConnections(lineId: string, maxConnections: number): Promise<void>;
  testConnection(): Promise<{ ok: boolean; message: string }>;
  lineActivity(lineId: string): Promise<LineActivity>;
  streamStatus(): Promise<StreamStatus[]>;
  kickExtra(lineId: string): Promise<void>;
  resetDevice(lineId: string): Promise<void>;
  createMacLine(input: { mac: string; deviceKey?: string | null; expiresAt: Date; maxConnections: number }): Promise<{ lineId: string }>;
  disableMac(lineId: string, mac: string): Promise<void>;
  bindMac(lineId: string, mac: string, deviceKey: string | null, expiresAt: Date, maxConnections: number): Promise<void>;
  macEnabled(mac: string): Promise<boolean>;
}

const mockMacs = new Map<string, { enabled: boolean; lineId: string; expiresAt: number; maxConnections: number }>();

export function resetMockMacs(): void {
  mockMacs.clear();
}

export type LineActivity = {
  state: string;
  reason: string;
  channel: string | null;
  connections: number;
  bannedDevice: boolean;
  bannedIp: boolean;
  appBlocked: boolean;
};

export type StreamStatus = {
  name: string;
  status: "up" | "unstable" | "down";
  affected: number;
  detail: string;
};

type PanelConfig = {
  adapter: string;
  panelUrl: string;
  panelApiKey: string;
};

async function readConfig(tenantId: string | null): Promise<PanelConfig> {
  if (!tenantId) return { adapter: "mock", panelUrl: "", panelApiKey: "" };
  const { readTenantSetting } = await import("./tenant-settings");
  return {
    adapter: (await readTenantSetting(tenantId, "adapter")) || "mock",
    panelUrl: await readTenantSetting(tenantId, "panel_url"),
    panelApiKey: await readTenantSetting(tenantId, "panel_api_key"),
  };
}

function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase();
  if (ip === "127.0.0.1" || ip === "::1" || ip === "0.0.0.0" || ip === "::") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("169.254.") || ip.startsWith("127.")) return true;
  if (ip.startsWith("172.")) {
    const second = Number(ip.split(".")[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) return true;
  return false;
}

async function assertSafePanelUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("URL du panneau invalide");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Le panneau doit utiliser http ou https");
  }
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host === "metadata.google.internal") {
    throw new Error("Hôte du panneau refusé");
  }
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((entry) => entry.address);
  if (addresses.length === 0 || addresses.some((address) => isPrivateAddress(address))) {
    throw new Error("Hôte du panneau refusé");
  }
  return url;
}

const mockConnector: IptvConnector = {
  id: "mock",
  async createLine(input) {
    return {
      lineId: `mock-${input.username}`,
      username: input.username,
      password: input.password,
    };
  },
  async renewLine() {},
  async setLineEnabled() {},
  async setMaxConnections() {},
  async testConnection() {
    return { ok: true, message: "Adaptateur d'exemple actif. Aucun serveur réel n'est appelé." };
  },
  async lineActivity(lineId) {
    const samples: Record<string, LineActivity> = {
      "mock-demo-2": {
        state: "channel_down",
        reason: "Le flux beIN Sports 1 est coupé côté serveur.",
        channel: "beIN Sports 1",
        connections: 1,
        bannedDevice: false,
        bannedIp: false,
        appBlocked: false,
      },
      "mock-relance-casa-1": {
        state: "max_connections",
        reason: "Trop de connexions en même temps.",
        channel: "Arryadia",
        connections: 3,
        bannedDevice: false,
        bannedIp: false,
        appBlocked: false,
      },
      "mock-sante.casa.device": {
        state: "banned_device",
        reason: "L'appareil n'est pas autorisé.",
        channel: "beIN Sports 2",
        connections: 1,
        bannedDevice: true,
        bannedIp: false,
        appBlocked: false,
      },
      "mock-sante.casa.ip": {
        state: "banned_ip",
        reason: "L'adresse IP est refusée.",
        channel: "Arryadia",
        connections: 1,
        bannedDevice: false,
        bannedIp: true,
        appBlocked: false,
      },
      "mock-sante.casa.app": {
        state: "app_blocked",
        reason: "L'application est bloquée.",
        channel: "beIN Sports 2",
        connections: 0,
        bannedDevice: false,
        bannedIp: false,
        appBlocked: true,
      },
      "mock-sante.casa.dns": {
        state: "isp_dns",
        reason: "Le fournisseur d'accès ou le DNS bloque le flux.",
        channel: "beIN Sports 1",
        connections: 1,
        bannedDevice: false,
        bannedIp: false,
        appBlocked: false,
      },
      "mock-sante.casa.login": {
        state: "bad_credentials",
        reason: "Identifiant ou mot de passe de ligne incorrect.",
        channel: null,
        connections: 0,
        bannedDevice: false,
        bannedIp: false,
        appBlocked: false,
      },
    };
    if (lineId.includes("casa.client")) return samples["mock-demo-2"];
    if (lineId.includes("relance.casa.1")) return samples["mock-relance-casa-1"];
    return samples[lineId] ?? {
      state: "active",
      reason: "Ligne active.",
      channel: null,
      connections: 1,
      bannedDevice: false,
      bannedIp: false,
      appBlocked: false,
    };
  },
  async streamStatus() {
    return [
      { name: "beIN Sports 1", status: "down", affected: 18, detail: "Flux serveur interrompu" },
      { name: "beIN Sports 2", status: "up", affected: 0, detail: "Stable" },
      { name: "Arryadia", status: "unstable", affected: 4, detail: "Coupures intermittentes" },
    ];
  },
  async kickExtra() {},
  async resetDevice() {},
  async createMacLine(input) {
    const lineId = `mock-mac-${input.mac}`;
    mockMacs.set(input.mac, {
      enabled: true,
      lineId,
      expiresAt: input.expiresAt.getTime(),
      maxConnections: input.maxConnections,
    });
    return { lineId };
  },
  async disableMac(_lineId, mac) {
    const current = mockMacs.get(mac);
    mockMacs.set(mac, {
      enabled: false,
      lineId: current?.lineId ?? `mock-mac-${mac}`,
      expiresAt: current?.expiresAt ?? 0,
      maxConnections: current?.maxConnections ?? 1,
    });
  },
  async bindMac(lineId, mac, _deviceKey, expiresAt, maxConnections) {
    mockMacs.set(mac, { enabled: true, lineId, expiresAt: expiresAt.getTime(), maxConnections });
  },
  async macEnabled(mac) {
    return mockMacs.get(mac)?.enabled ?? false;
  },
};

function xtreamConnector(config: PanelConfig): IptvConnector {
  async function call(action: string, params: Record<string, string>) {
    if (!config.panelUrl || !config.panelApiKey) {
      throw new Error("URL et clé API du panneau requises");
    }
    const url = await assertSafePanelUrl(config.panelUrl);
    url.searchParams.set("api_key", config.panelApiKey);
    url.searchParams.set("action", action);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Panneau IPTV: HTTP ${response.status}`);
    const text = await response.text();
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return { raw: text };
    }
  }

  async function callAny(actions: string[], params: Record<string, string>) {
    let last: unknown;
    for (const action of actions) {
      try {
        return await call(action, params);
      } catch (error) {
        last = error;
      }
    }
    throw last instanceof Error ? last : new Error("Panneau IPTV indisponible");
  }

  function asRows(data: Record<string, unknown>): Record<string, unknown>[] {
    if (Array.isArray(data)) return data as Record<string, unknown>[];
    for (const key of ["streams", "data", "lines", "connections", "live", "result"]) {
      if (Array.isArray(data[key])) return data[key] as Record<string, unknown>[];
    }
    return [];
  }

  return {
    id: "xtream",
    async createLine(input) {
      const data = await call("create_line", {
        username: input.username,
        password: input.password,
        exp_date: String(Math.floor(input.expiresAt.getTime() / 1000)),
        max_connections: String(input.maxConnections),
      });
      const lineId = String(data.id ?? data.line_id ?? data.user_id ?? input.username);
      return { lineId, username: input.username, password: input.password };
    },
    async renewLine(lineId, expiresAt) {
      await call("edit_line", {
        id: lineId,
        exp_date: String(Math.floor(expiresAt.getTime() / 1000)),
      });
    },
    async setLineEnabled(lineId, enabled) {
      await call(enabled ? "enable_line" : "disable_line", { id: lineId });
    },
    async setMaxConnections(lineId, maxConnections) {
      await call("edit_line", { id: lineId, max_connections: String(maxConnections) });
    },
    async testConnection() {
      try {
        await call("user_info", {});
        return { ok: true, message: "Le panneau a répondu." };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Échec de connexion" };
      }
    },
    async lineActivity(lineId) {
      try {
        const data = await callAny(["user_info", "get_line", "line_info"], { id: lineId, user_id: lineId });
        let connections = Number(data.active_cons ?? data.connections ?? data.active_connections ?? 0);
        const max = Number(data.max_connections ?? 1);
        const enabled = String(data.enabled ?? data.admin_enabled ?? "1") !== "0";
        const exp = Number(data.exp_date ?? data.expire ?? 0);
        const expired = exp > 0 && exp * (exp < 10_000_000_000 ? 1000 : 1) < Date.now();
        let channel = data.channel || data.stream_display_name || data.last_stream ? String(data.channel ?? data.stream_display_name ?? data.last_stream) : null;
        try {
          const live = await callAny(["live_connections", "user_activity", "activity_logs"], { id: lineId, user_id: lineId });
          const rows = asRows(live);
          const mine = rows.filter((row) => {
            const id = String(row.user_id ?? row.line_id ?? row.id ?? "");
            const username = String(row.username ?? "");
            return id === lineId || (username !== "" && username === String(data.username ?? ""));
          });
          const picked = mine.length > 0 ? mine : rows.length === 1 && String(rows[0]?.username ?? rows[0]?.user_id ?? "") === "" ? rows : mine;
          if (picked.length > 0) {
            connections = Math.max(connections, picked.length);
            const stream = picked[0]?.stream_display_name ?? picked[0]?.channel ?? picked[0]?.stream;
            if (stream) channel = String(stream);
          }
        } catch {
          // Le panneau peut ne pas exposer les connexions en direct.
        }
        const bannedDevice = String(data.banned ?? data.is_banned ?? "") === "1" || String(data.admin_notes ?? "").toLowerCase().includes("device");
        const bannedIp = String(data.forced_country ?? "") === "ban" || String(data.ip_banned ?? "") === "1";
        const appBlocked = String(data.is_restreamer ?? "") === "block" || String(data.app_blocked ?? "") === "1";
        const badCredentials = String(data.auth_error ?? data.bad_credentials ?? "") === "1";
        const ispDns = String(data.isp_block ?? data.dns_block ?? "") === "1";
        let state = "active";
        let reason = "Ligne active.";
        if (!enabled) {
          state = "suspended";
          reason = "Ligne bloquée sur le serveur.";
        } else if (expired) {
          state = "expired";
          reason = "La ligne a expiré.";
        } else if (bannedDevice) {
          state = "banned_device";
          reason = "L'appareil n'est pas autorisé.";
        } else if (bannedIp) {
          state = "banned_ip";
          reason = "L'adresse IP est refusée.";
        } else if (appBlocked) {
          state = "app_blocked";
          reason = "L'application est bloquée.";
        } else if (connections > max) {
          state = "max_connections";
          reason = "Trop de connexions en même temps.";
        } else if (badCredentials) {
          state = "bad_credentials";
          reason = "Identifiant ou mot de passe de ligne incorrect.";
        } else if (ispDns) {
          state = "isp_dns";
          reason = "Le fournisseur d'accès ou le DNS bloque le flux.";
        }
        return { state, reason, channel, connections, bannedDevice, bannedIp, appBlocked };
      } catch {
        return {
          state: "active",
          reason: "Activité indisponible sur ce panneau.",
          channel: null,
          connections: 0,
          bannedDevice: false,
          bannedIp: false,
          appBlocked: false,
        };
      }
    },
    async streamStatus() {
      try {
        const data = await callAny(["stream_status", "get_streams", "streams"], {});
        return asRows(data).map((item) => {
          const raw = String(item.status ?? item.stream_status ?? item.health ?? "up").toLowerCase();
          const status = raw === "down" || raw === "offline" || raw === "0" ? "down" : raw === "unstable" || raw === "degraded" ? "unstable" : "up";
          return {
            name: String(item.name ?? item.stream_display_name ?? item.title ?? "Chaîne"),
            status,
            affected: Number(item.affected ?? item.clients ?? 0),
            detail: String(item.detail ?? item.notes ?? (status === "down" ? "Flux serveur interrompu" : status === "unstable" ? "Coupures intermittentes" : "Stable")),
          };
        });
      } catch {
        return [];
      }
    },
    async kickExtra(lineId) {
      await call("kick_line", { id: lineId }).catch(() => undefined);
    },
    async resetDevice(lineId) {
      await call("edit_line", { id: lineId, reset_device: "1" }).catch(() => undefined);
    },
    async createMacLine(input) {
      const data = await callAny(["create_mag", "create_line"], {
        mac: input.mac,
        mac_address: input.mac,
        device_key: input.deviceKey ?? "",
        exp_date: String(Math.floor(input.expiresAt.getTime() / 1000)),
        max_connections: String(input.maxConnections),
        is_mag: "1",
      });
      return { lineId: String(data.id ?? data.mag_id ?? data.line_id ?? input.mac) };
    },
    async disableMac(lineId, mac) {
      await callAny(["disable_mag", "disable_line"], { id: lineId, mac, mac_address: mac });
    },
    async bindMac(lineId, mac, deviceKey, expiresAt, maxConnections) {
      await callAny(["edit_mag", "edit_line"], {
        id: lineId,
        mac,
        mac_address: mac,
        device_key: deviceKey ?? "",
        exp_date: String(Math.floor(expiresAt.getTime() / 1000)),
        max_connections: String(maxConnections),
        enabled: "1",
      });
    },
    async macEnabled(mac) {
      try {
        const data = await callAny(["mag_info", "user_info"], { mac, mac_address: mac });
        return String(data.enabled ?? data.admin_enabled ?? "1") !== "0";
      } catch {
        return false;
      }
    },
  };
}

export async function getConnector(tenantId: string | null): Promise<IptvConnector> {
  const config = await readConfig(tenantId);
  if (config.adapter === "xtream" && config.panelUrl && config.panelApiKey) {
    return xtreamConnector(config);
  }
  return mockConnector;
}

export async function connectorStatus(tenantId: string | null): Promise<{ adapter: string; sample: boolean; panelUrl: string; hasKey: boolean }> {
  const config = await readConfig(tenantId);
  const live = config.adapter === "xtream" && Boolean(config.panelUrl && config.panelApiKey);
  return {
    adapter: live ? "xtream" : "mock",
    sample: !live,
    panelUrl: config.panelUrl,
    hasKey: Boolean(config.panelApiKey),
  };
}
