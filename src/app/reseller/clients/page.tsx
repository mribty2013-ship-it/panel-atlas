import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { refreshExpired } from "@/lib/expiry";
import { SwipeCard } from "@/components/swipe-card";
import { MacTransferForm } from "@/components/mac-transfer-form";
import { macTransferEnabled } from "@/lib/mac-access";
import { transferWindow } from "@/lib/mac-transfer";
import { platformLabel } from "@/lib/player-label";
import { classicLinesEnabled } from "@/lib/classic-lines";

function whatsappLink(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("0") ? `212${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

export default async function ResellerClients({ searchParams }: { searchParams: Promise<{ q?: string; mac?: string }> }) {
  await refreshExpired();
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const macEnabled = await macTransferEnabled(user!.tenantId, user!.resellerId);
  const classic = await classicLinesEnabled(user!.tenantId);
  const scope = user!.parentResellerId
    ? "s.reseller_id = $1"
    : "(s.reseller_id = $1 or s.reseller_id in (select id from resellers where parent_reseller_id = $1))";
  const rows = await sql<{
    id: string;
    customer_name: string;
    customer_phone: string | null;
    line_username: string;
    status: string;
    expires_at: string;
    max_connections: number;
    device_label: string | null;
    last_activity_at: string | null;
    plan_id: string;
    device_mac: string | null;
    tenant_id: string | null;
    platform: string | null;
    app_version: string | null;
    last_seen_at: string | null;
  }>(
    `select s.id, s.customer_name, s.customer_phone, s.line_username, s.status, s.expires_at::text,
            s.max_connections, s.device_label, s.last_activity_at::text, s.plan_id, s.device_mac, s.tenant_id,
            d.platform, d.app_version, d.last_seen_at::text
     from subscriptions s
     left join player_devices d on d.subscription_id = s.id
     where ${scope}
       and ($2 = '' or s.customer_name ilike '%' || $2 || '%' or s.line_username ilike '%' || $2 || '%' or coalesce(s.device_mac, '') ilike '%' || $2 || '%')
     order by s.created_at desc
     limit 30`,
    [user!.resellerId, q],
  );
  const plans = await sql<{ id: string; name_fr: string; name_ar: string }>(
    "select id, name_fr, name_ar from plans where active = true order by sort_order",
  );
  const tree = user!.parentResellerId
    ? []
    : await sql<{ id: string; name: string }>(
        `select r.id, u.name from resellers r join users u on u.id = r.user_id
         where r.id = $1 or r.parent_reseller_id = $1 order by u.name`,
        [user!.resellerId],
      );
  const windows = macEnabled
    ? await Promise.all(rows.map((row) => transferWindow(row.id, row.tenant_id)))
    : [];
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>{t.clients}</h1>
        <Link className="btn" href="/reseller/appareils">Activer un appareil</Link>
      </div>
      {classic ? <p><a href="/reseller/clients/new?classic=1">Ligne classique</a></p> : null}
      {params.mac && params.mac !== "ok" ? <p className="error">{params.mac}</p> : null}
      {params.mac === "ok" ? <p className="done">Transfert effectué. Le temps restant est conservé.</p> : null}
      <form className="row" method="get">
        <input name="q" defaultValue={q} placeholder={t.search} />
        <button className="btn secondary" type="submit">{t.search}</button>
        <a className="btn secondary" href="/api/reseller/lines-export">{t.exportCsv}</a>
      </form>
      <form action="/api/reseller/lines" method="post" className="card" style={{ marginTop: 12 }}>
        <input type="hidden" name="action" value="bulk-renew" />
        <p className="muted">Cochez des appareils, puis renouvelez-les d&apos;un coup pour 1 mois.</p>
        <button className="btn" type="submit">{t.renew}</button>
        <div className="grid" style={{ marginTop: 12 }}>
          {rows.map((row, index) => (
            <SwipeCard key={row.id} subscriptionId={row.id} whatsapp={whatsappLink(row.customer_phone)}>
              <label className="pick"><input type="checkbox" name="ids" value={row.id} /> <b>{row.customer_name}</b></label>
              <div><b>{row.device_mac ?? "MAC en attente"}</b></div>
              <div className="muted">{platformLabel(row.platform)} · {row.app_version ?? "version inconnue"} · vu {row.last_seen_at?.slice(0, 16).replace("T", " ") ?? "—"}</div>
              <div className="muted">{row.customer_phone}</div>
              <div className="muted">{row.status === "active" ? t.active : row.status === "expired" ? t.expired : t.suspended} · {row.expires_at.slice(0, 10)} · {row.max_connections} conn.</div>
              {macEnabled && row.status === "active" ? (
                <MacTransferForm
                  subscriptionId={row.id}
                  currentMac={row.device_mac}
                  blockedMessage={windows[index]?.blocked ? windows[index].message : null}
                  admin={false}
                />
              ) : null}
              <div className="muted">Activité: {row.last_activity_at?.slice(0, 16).replace("T", " ") ?? "—"}</div>
              {row.status === "suspended" ? (
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn secondary" formAction="/api/reseller/line-status" name="subscriptionId" value={`${row.id}:active`} type="submit">{t.reactivate}</button>
                </div>
              ) : null}
              <div className="muted"><a href="/reseller/sante">Santé de l&apos;appareil</a></div>
              <details className="line-more">
                <summary>Réglages de l&apos;appareil</summary>
                <div className="row">
                  <select name={`plan-${row.id}`} defaultValue={row.plan_id}>
                    {plans.map((plan) => <option key={plan.id} value={plan.id}>{locale === "ar" ? plan.name_ar : plan.name_fr}</option>)}
                  </select>
                  <button className="btn secondary" formAction="/api/reseller/line-plan" name="subscriptionId" value={row.id} type="submit">Formule</button>
                </div>
                <div className="row">
                  <input name={`max-${row.id}`} type="number" min={1} max={10} defaultValue={row.max_connections} />
                  <button className="btn secondary" formAction="/api/reseller/line-device" name="subscriptionId" value={row.id} type="submit">Connexions</button>
                  <button className="btn secondary" formAction="/api/reseller/line-device" name="reset" value={row.id} type="submit">Réinit. appareil</button>
                </div>
                {tree.length > 0 ? (
                  <div className="row">
                    <select name={`target-${row.id}`}>
                      {tree.map((seller) => <option key={seller.id} value={seller.id}>{seller.name}</option>)}
                    </select>
                    <button className="btn secondary" formAction="/api/transfer" name="subscriptionId" value={row.id} type="submit">{t.transfer}</button>
                  </div>
                ) : null}
              </details>
            </SwipeCard>
          ))}
        </div>
      </form>
    </>
  );
}
