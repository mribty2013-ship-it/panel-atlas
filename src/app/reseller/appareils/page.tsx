import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { lookupPendingDevice } from "@/lib/player";
import { normalizeMac } from "@/lib/mac";
import { MacScanField } from "@/components/mac-scan-field";
import { platformLabel } from "@/lib/player-label";
import { classicLinesEnabled } from "@/lib/classic-lines";

function readLookup(raw: string | undefined): { mac: string; key: string } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { mac?: string; key?: string };
    const mac = normalizeMac(parsed.mac ?? "");
    const key = String(parsed.key ?? "").trim();
    if (!mac || !key) return null;
    return { mac, key };
  } catch {
    return null;
  }
}

export default async function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<{ mac?: string; error?: string; ok?: string }>;
}) {
  const user = await getSessionUser();
  const params = await searchParams;
  const plans = await sql<{ id: string; name_fr: string; months: number }>(
    "select id, name_fr, months from plans where active = true order by sort_order",
  );
  const saved = readLookup((await cookies()).get("device_lookup")?.value);
  const wanted = normalizeMac(params.mac ?? "");
  const device =
    saved && wanted && saved.mac === wanted && user?.tenantId
      ? await lookupPendingDevice(user.tenantId, saved.mac, saved.key)
      : null;
  const classic = await classicLinesEnabled(user?.tenantId);
  const claims = await sql<{ mac: string; customer_name: string | null; customer_phone: string | null }>(
    `select mac, customer_name, customer_phone from player_mac_claims
     where reseller_id = $1 and status = 'open' order by created_at desc limit 12`,
    [user!.resellerId],
  );
  const pending = await sql<{ mac: string; platform: string; last_seen_at: string }>(
    `select mac, platform, last_seen_at::text
     from player_devices
     where tenant_id = $1 and status = 'pending'
     order by last_seen_at desc
     limit 12`,
    [user!.tenantId],
  );
  return (
    <>
      <h1>Activer un appareil</h1>
      <p className="muted">C&apos;est le parcours client. Saisissez ou scannez le MAC et la clé affichés sur IA Player, puis choisissez la formule.</p>
      {classic ? <p><a href="/reseller/clients/new?classic=1">Ligne classique</a></p> : null}
      {params.error ? <p className="error">{params.error}</p> : null}
      {params.ok ? <p className="done">Appareil activé. Le lecteur se débloque tout seul.</p> : null}
      <form className="card" action="/api/reseller/device-lookup" method="post">
        <MacScanField name="mac" defaultValue={params.mac ?? ""} />
        <label className="field">Clé appareil<input name="key" required /></label>
        <button className="btn" type="submit">Voir l&apos;appareil</button>
      </form>
      {device && saved ? (
        <form className="card" action="/api/reseller/device-activate" method="post" style={{ marginTop: 12 }}>
          <p><b>{device.mac}</b></p>
          <p className="muted">{device.status === "pending" ? "En attente d'activation" : device.status} · {platformLabel(device.platform)}</p>
          <input type="hidden" name="mac" value={device.mac} />
          <label className="field">Nom du client<input name="name" required /></label>
          <label className="field">Téléphone<input name="phone" required /></label>
          <label className="field">
            Formule
            <select name="planId" required>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>{plan.name_fr}</option>
              ))}
            </select>
          </label>
          <button className="btn" type="submit" disabled={device.status !== "pending"}>Activer et déduire les crédits</button>
        </form>
      ) : null}
      <h2 style={{ marginTop: 18 }}>MAC envoyés par les clients</h2>
      <div className="grid">
        {claims.length === 0 ? <p className="muted">Aucun MAC en attente.</p> : null}
        {claims.map((row) => (
          <div key={row.mac} className="card">
            <b>{row.mac}</b>
            <p className="muted">{row.customer_name ?? "Client"} · {row.customer_phone ?? "—"}</p>
          </div>
        ))}
      </div>
      <h2 style={{ marginTop: 18 }}>En attente</h2>
      <div className="grid">
        {pending.length === 0 ? <p className="muted">Aucun appareil en attente.</p> : null}
        {pending.map((row) => (
          <div key={row.mac} className="card">
            <b>{row.mac}</b>
            <p className="muted">{platformLabel(row.platform)} · vu {row.last_seen_at.slice(0, 16).replace("T", " ")}</p>
          </div>
        ))}
      </div>
    </>
  );
}
