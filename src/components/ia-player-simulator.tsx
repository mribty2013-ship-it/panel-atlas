"use client";

import { useEffect, useState } from "react";

type Status = {
  state: string;
  mac: string;
  message: string;
  expiresAt: string | null;
  contact: { name: string | null; whatsapp: string | null };
};

type Access = {
  mode: string;
  expiresAt: string;
  playlistUrl: string;
  xtream: { baseUrl: string; username: string } | null;
};

function randomMac(): string {
  const bytes = Array.from({ length: 6 }, () => Math.floor(Math.random() * 256));
  bytes[0] = (bytes[0] | 0x02) & 0xfe;
  return bytes.map((byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(":");
}

async function signedFetch(path: string, payload: unknown, token?: string) {
  const body = JSON.stringify(payload ?? {});
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed = await fetch("/api/simulator/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timestamp, method: "POST", path, body }),
  });
  const auth = (await signed.json()) as { tenantCode?: string; signature?: string; error?: string };
  if (!signed.ok || !auth.signature || !auth.tenantCode) throw new Error(auth.error || "Signature impossible");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Atlas-Tenant": auth.tenantCode,
    "X-Atlas-Timestamp": timestamp,
    "X-Atlas-Signature": auth.signature,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { method: "POST", headers, body });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export function IaPlayerSimulator() {
  const [mac, setMac] = useState("");
  const [deviceKey, setDeviceKey] = useState("");
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("ia-player-sim");
    if (saved) {
      const parsed = JSON.parse(saved) as { mac: string; deviceKey: string; token?: string };
      setMac(parsed.mac);
      setDeviceKey(parsed.deviceKey);
      setToken(parsed.token ?? "");
      return;
    }
    const created = { mac: randomMac(), deviceKey: String(Math.floor(100000 + Math.random() * 900000)) };
    localStorage.setItem("ia-player-sim", JSON.stringify(created));
    setMac(created.mac);
    setDeviceKey(created.deviceKey);
  }, []);

  useEffect(() => {
    if (!mac || !deviceKey) return;
    let stop = false;
    let busy = false;
    async function tick() {
      if (busy) return;
      busy = true;
      try {
        const saved = JSON.parse(localStorage.getItem("ia-player-sim") || "{}") as { token?: string };
        let nextToken = saved.token || "";
        if (!nextToken) {
          const registered = await signedFetch("/api/v1/device/register", {
            mac,
            deviceKey,
            appVersion: "sim-1.0",
            platform: "simulator",
            tenantCode: "ATLAS",
          });
          if (!registered.ok) throw new Error(registered.data.error || "Enregistrement refusé");
          nextToken = String(registered.data.token ?? "");
          localStorage.setItem("ia-player-sim", JSON.stringify({ mac, deviceKey, token: nextToken }));
        }
        if (!stop) setToken(nextToken);
        let current = await signedFetch("/api/v1/device/status", {}, nextToken);
        if (current.status === 401) {
          localStorage.setItem("ia-player-sim", JSON.stringify({ mac, deviceKey }));
          const registered = await signedFetch("/api/v1/device/register", {
            mac,
            deviceKey,
            appVersion: "sim-1.0",
            platform: "simulator",
            tenantCode: "ATLAS",
          });
          if (!registered.ok) throw new Error(registered.data.error || "Enregistrement refusé");
          nextToken = String(registered.data.token ?? "");
          localStorage.setItem("ia-player-sim", JSON.stringify({ mac, deviceKey, token: nextToken }));
          if (!stop) setToken(nextToken);
          current = await signedFetch("/api/v1/device/status", {}, nextToken);
        }
        if (!current.ok) throw new Error(current.data.error || "Statut indisponible");
        if (stop) return;
        setStatus(current.data as Status);
        setError("");
        if (current.data.state === "active") {
          const unlocked = await signedFetch("/api/v1/device/access", {}, nextToken);
          if (!stop && unlocked.ok) setAccess(unlocked.data as Access);
        } else if (!stop) {
          setAccess(null);
        }
      } finally {
        busy = false;
      }
    }
    tick().catch((reason: unknown) => {
      if (!stop) setError(reason instanceof Error ? reason.message : "Simulateur indisponible");
    });
    const timer = window.setInterval(() => {
      tick().catch(() => undefined);
    }, 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [mac, deviceKey]);

  return (
    <main className="player-shell">
      <p className="player-kicker">IA Player</p>
      <h1>Simulateur</h1>
      <p className="muted">Cet écran reproduit l&apos;application IA Player pour la démonstration. Le vrai lecteur est publié à part.</p>
      {error ? <p className="error">{error}</p> : null}
      <section className="player-activate">
        <p className="muted">{status?.message ?? "Enregistrement…"}</p>
        <p className="player-mac">{mac || "—"}</p>
        <p className="player-key">Clé {deviceKey || "—"}</p>
        <p className="muted">État : {status?.state ?? "pending"}</p>
      </section>
      {status && status.state !== "active" && status.state !== "pending" ? (
        <div className="card">
          <p>{status.message}</p>
          <p>Contactez votre revendeur{status.contact.name ? ` · ${status.contact.name}` : ""}.</p>
          {status.contact.whatsapp ? <a className="btn" href={status.contact.whatsapp}>WhatsApp</a> : null}
        </div>
      ) : null}
      {access ? (
        <div className="card" style={{ marginTop: 12 }}>
          <p className="done">Appareil débloqué. Accès reçu sans saisie d&apos;URL.</p>
          <p className="muted">Mode {access.mode} · expire {access.expiresAt.slice(0, 10)}</p>
          <p className="muted">Playlist : {access.playlistUrl}</p>
          {access.xtream ? <p className="muted">Xtream {access.xtream.baseUrl} · {access.xtream.username}</p> : null}
          <video className="player-video" src="/api/v1/device/media/sample" controls autoPlay playsInline muted />
        </div>
      ) : null}
      {token ? <p className="muted">Jeton appareil reçu. Les identifiants de ligne ne sont demandés qu&apos;après activation.</p> : null}
    </main>
  );
}
