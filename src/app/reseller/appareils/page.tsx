import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { lookupPendingDevice } from "@/lib/player";
import { normalizeMac } from "@/lib/mac";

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
      <p className="muted">Saisissez le MAC et la clé affichés sur IA Player. L&apos;appareil reste en attente jusqu&apos;à l&apos;activation.</p>
      {params.error ? <p className="error">{params.error}</p> : null}
      {params.ok ? <p className="done">Appareil activé. Le lecteur se débloque tout seul.</p> : null}
      <form className="card" action="/api/reseller/device-lookup" method="post">
        <label className="field">MAC<input name="mac" defaultValue={params.mac ?? ""} placeholder="XX:XX:XX:XX:XX:XX" required /></label>
        <label className="field">Clé appareil<input name="key" required /></label>
        <button className="btn" type="submit">Voir l&apos;appareil</button>
      </form>
      {device && saved ? (
        <form className="card" action="/api/reseller/device-activate" method="post" style={{ marginTop: 12 }}>
          <p><b>{device.mac}</b></p>
          <p className="muted">{device.status === "pending" ? "En attente d'activation" : device.status} · {device.platform}</p>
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
      <h2 style={{ marginTop: 18 }}>En attente</h2>
      <div className="grid">
        {pending.length === 0 ? <p className="muted">Aucun appareil en attente.</p> : null}
        {pending.map((row) => (
          <div key={row.mac} className="card">
            <b>{row.mac}</b>
            <p className="muted">{row.platform} · vu {row.last_seen_at.slice(0, 16).replace("T", " ")}</p>
          </div>
        ))}
      </div>
    </>
  );
}
