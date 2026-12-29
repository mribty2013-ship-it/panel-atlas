import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { refreshExpired } from "@/lib/expiry";
import { macTransferEnabledForLine } from "@/lib/mac-access";
import { classicLinesEnabled } from "@/lib/classic-lines";
import { platformLabel } from "@/lib/player-label";

export default async function ClientHome({ searchParams }: { searchParams: Promise<{ signale?: string; mac?: string }> }) {
  await refreshExpired();
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const sub = (
    await sql<{
      id: string;
      status: string;
      expires_at: string;
      line_username: string;
      line_password: string;
      customer_name: string;
      device_mac: string | null;
      device_key: string | null;
      tenant_id: string | null;
    }>(
      `select id, status, expires_at::text, line_username, line_password, customer_name, device_mac, device_key, tenant_id
       from subscriptions where customer_user_id = $1 order by created_at desc limit 1`,
      [user!.id],
    )
  )[0];
  const plans = await sql<{ id: string; name_fr: string; name_ar: string }>(
    "select id, name_fr, name_ar from plans where active = true order by sort_order",
  );
  const params = await searchParams;
  const reported = params.signale === "1";
  if (!sub) return <p>{t.noLine}</p>;
  const macOn = await macTransferEnabledForLine(sub.id);
  const classic = await classicLinesEnabled(sub.tenant_id);
  const device = (
    await sql<{ platform: string; app_version: string | null; last_seen_at: string }>(
      "select platform, app_version, last_seen_at::text from player_devices where subscription_id = $1",
      [sub.id],
    )
  )[0];
  const days = Math.ceil((new Date(sub.expires_at).getTime() - Date.now()) / 86400000);
  return (
    <>
      <h1>{t.welcome}</h1>
      {reported ? <div className="banner">Signalement envoyé à votre vendeur.</div> : null}
      <div className="card">
        <p>{sub.customer_name}</p>
        <p>
          {t.status}: {sub.status === "active" ? t.active : t.inactive}
        </p>
        <p>
          {t.expiry}: {sub.expires_at.slice(0, 10)}
        </p>
        <p>
          {t.remaining}: {days}
        </p>
        <p>MAC: {sub.device_mac ?? "—"}</p>
        <p>{platformLabel(device?.platform)} · {device?.app_version ?? "—"}</p>
        <p className="muted">Vu {device?.last_seen_at?.slice(0, 16).replace("T", " ") ?? "—"}</p>
        {classic ? (
          <>
            <p>{t.lineUser}: {sub.line_username}</p>
            <p>{t.linePass}: {sub.line_password}</p>
          </>
        ) : null}
        {macOn && sub.device_key ? <p>Clé appareil: {sub.device_key}</p> : null}
        <form action="/api/client/renew" method="post" className="row">
          <input type="hidden" name="subscriptionId" value={sub.id} />
          <select name="planId" defaultValue={plans[0]?.id}>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {locale === "ar" ? plan.name_ar : plan.name_fr}
              </option>
            ))}
          </select>
          <button className="btn" type="submit">
            {t.renew}
          </button>
        </form>
      </div>
      {macOn ? (
        <form className="card" style={{ marginTop: 12 }} action="/api/client/mac-transfer" method="post">
          <h2>Demande de transfert</h2>
          {params.mac === "demande" ? <p className="done">Demande envoyée à votre vendeur.</p> : null}
          {params.mac === "invalide" ? <p className="error">MAC invalide.</p> : null}
          {params.mac === "deja" ? <p className="error">Une demande est déjà en attente.</p> : null}
          <label className="field">Nouveau MAC<input name="newMac" required placeholder="XX:XX:XX:XX:XX:XX" /></label>
          <label className="field">Clé appareil (optionnel)<input name="deviceKey" /></label>
          <button className="btn" type="submit">Envoyer la demande</button>
        </form>
      ) : null}
      <form className="card" style={{ marginTop: 12 }} action="/api/client/report" method="post">
        <h2>{t.reportIssue}</h2>
        <label className="field">Chaîne<input name="channel" placeholder="beIN Sports 1" /></label>
        <label className="field">Message<input name="message" required placeholder="Le flux s'est arrêté" /></label>
        <button className="btn" type="submit">{t.reportIssue}</button>
      </form>
    </>
  );
}
