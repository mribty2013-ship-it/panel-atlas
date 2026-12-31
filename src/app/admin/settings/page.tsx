import { getDict } from "@/lib/i18n";
import { connectorStatus, getConnector } from "@/lib/connectors";
import { getSessionUser } from "@/lib/auth";
import { tenantSettingNumber, readTenantSetting, platformPanelDefault } from "@/lib/tenant-settings";
import { sql } from "@/lib/db";
import { tenantMacTransferOn } from "@/lib/mac-access";
import { ensureAppKey } from "@/lib/device-auth";
import { readStoreTestUntil, storeTestAllowed } from "@/lib/store-access";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  const user = await getSessionUser();
  const { t } = await getDict();
  const tenantId = user?.tenantId ?? null;
  const status = await connectorStatus(tenantId);
  const adapter = tenantId ? (await readTenantSetting(tenantId, "adapter")) || "mock" : "mock";
  const extras = {
    trial_hours: String(await tenantSettingNumber(tenantId, "trial_hours", 24)),
    trial_daily_limit: String(await tenantSettingNumber(tenantId, "trial_daily_limit", 5)),
    expiry_soon_days: String(await tenantSettingNumber(tenantId, "expiry_soon_days", 7)),
    payment_due_day: String(await tenantSettingNumber(tenantId, "payment_due_day", 20)),
    overdue_warn_days: String(await tenantSettingNumber(tenantId, "overdue_warn_days", 3)),
    overdue_block_days: String(await tenantSettingNumber(tenantId, "overdue_block_days", 15)),
    low_credit: String(await tenantSettingNumber(tenantId, "low_credit", 80)),
    max_connections: String(await tenantSettingNumber(tenantId, "max_connections", 1)),
  };
  const test = (await searchParams).test;
  const result = test ? await (await getConnector(tenantId)).testConnection() : null;
  const platformDefault = platformPanelDefault();
  const macOn = await tenantMacTransferOn(tenantId);
  const classicOn = tenantId ? (await readTenantSetting(tenantId, "classic_lines_enabled")) === "1" : false;
  const storeTestUntil = await readStoreTestUntil(tenantId);
  const storeTestOpenNow = Boolean(storeTestUntil);
  const playerCode = tenantId
    ? ((await sql<{ player_code: string | null }>("select player_code from tenants where id = $1", [tenantId]))[0]?.player_code ?? "")
    : "";
  const appKey = tenantId ? await ensureAppKey(tenantId) : "";
  const macRules = {
    yearly: String(await tenantSettingNumber(tenantId, "mac_transfer_yearly_limit", 1)),
    cooldown: String(await tenantSettingNumber(tenantId, "mac_transfer_cooldown_hours", 0)),
    exceptions: String(await tenantSettingNumber(tenantId, "mac_exception_per_1000", 1)),
  };
  const grossistes = tenantId
    ? await sql<{ id: string; name: string; enabled: boolean | null }>(
        `select r.id, u.name, g.enabled
         from resellers r
         join users u on u.id = r.user_id
         left join mac_transfer_grossiste g on g.reseller_id = r.id
         where r.tenant_id = $1 and r.parent_reseller_id is null
         order by u.name`,
        [tenantId],
      )
    : [];
  return (
    <>
      <h1>{t.settings}</h1>
      <form className="card" action="/api/admin/settings" method="post">
        <label className="field">
          {t.adapter}
          <select name="adapter" defaultValue={adapter}>
            <option value="mock">mock</option>
            <option value="xtream">Xtream / XUI.one</option>
          </select>
        </label>
        <label className="field">
          {t.panelUrl}
          <input name="panelUrl" defaultValue={status.panelUrl} placeholder="https://panel.example.com/api" />
        </label>
        <label className="field">
          {t.apiKey}
          <input name="apiKey" type="password" placeholder={status.hasKey ? "••••••••" : ""} />
        </label>
        <label className="field">{t.trialHours}<input name="trialHours" type="number" min={1} defaultValue={extras.trial_hours} /></label>
        <label className="field">{t.trialLimit}<input name="trialLimit" type="number" min={0} defaultValue={extras.trial_daily_limit} /></label>
        <label className="field">{t.soonDays}<input name="soonDays" type="number" min={1} defaultValue={extras.expiry_soon_days} /></label>
        <label className="field">{t.dueDay}<input name="dueDay" type="number" min={1} max={28} defaultValue={extras.payment_due_day} /></label>
        <label className="field">{t.warnDays}<input name="warnDays" type="number" min={0} defaultValue={extras.overdue_warn_days} /></label>
        <label className="field">{t.blockDays}<input name="blockDays" type="number" min={1} defaultValue={extras.overdue_block_days} /></label>
        <label className="field">{t.lowCredit}<input name="lowCredit" type="number" min={0} defaultValue={extras.low_credit} /></label>
        <label className="field">{t.maxConnections}<input name="maxConnections" type="number" min={1} max={10} defaultValue={extras.max_connections} /></label>
        <button className="btn" type="submit">
          {t.save}
        </button>
      </form>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>IA Player</h2>
        <p className="muted">Code serveur et clé application à intégrer dans IA Player. La clé signe chaque requête de l&apos;API appareils.</p>
        <p>Code serveur : <b>{playerCode || "—"}</b></p>
        <p>Clé application : <b>{appKey ? "••••••••" : "—"}</b></p>
        {appKey ? (
          <details>
            <summary>Afficher la clé pour la copier dans IA Player</summary>
            <p><code>{appKey}</code></p>
          </details>
        ) : null}
        <form action="/api/admin/ia-player-key" method="post">
          <button className="btn secondary" type="submit">Renouveler la clé</button>
        </form>
      </div>
      <form className="card" action="/api/admin/store-test" method="post" style={{ marginTop: 12 }}>
        <h2>Mode test boutique</h2>
        <p className="muted">Ouvre temporairement les boutiques de ce serveur, sans lien personnel. En production, ce mode reste éteint.</p>
        {storeTestAllowed() ? (
          <>
            <label className="row">
              <input type="checkbox" name="storeTest" value="1" defaultChecked={storeTestOpenNow} />
              Ouvrir les boutiques en mode test
            </label>
            <label className="field">Durée (heures)<input name="hours" type="number" min={1} max={24} defaultValue={2} /></label>
            <p className="muted">État actuel : {storeTestOpenNow ? `ouvert jusqu'à ${storeTestUntil.slice(0, 16).replace("T", " ")}` : "fermé"}.</p>
            <button className="btn" type="submit">Enregistrer le mode test</button>
          </>
        ) : (
          <p className="muted">Mode test indisponible sur ce déploiement.</p>
        )}
      </form>
      <form className="card" action="/api/admin/classic-lines" method="post" style={{ marginTop: 12 }}>
        <h2>Lignes classiques</h2>
        <p className="muted">Option avancée, désactivée par défaut. Le parcours normal est l&apos;appareil IA Player.</p>
        <label className="row">
          <input type="checkbox" name="classicLines" value="1" defaultChecked={classicOn} />
          Autoriser les lignes identifiant et mot de passe
        </label>
        <p className="muted">État actuel : {classicOn ? "activé" : "désactivé"}.</p>
        <button className="btn" type="submit">Enregistrer les lignes classiques</button>
      </form>
      <form className="card" action="/api/admin/mac-settings" method="post" style={{ marginTop: 12 }}>
        <h2>Transfert de MAC</h2>
        <p className="muted">
          Désactivé par défaut. Tant que c&apos;est éteint, les revendeurs et les clients ne voient ni le bouton de transfert ni le formulaire de demande.
        </p>
        <label className="row">
          <input type="checkbox" name="macTransferEnabled" value="1" defaultChecked={macOn} />
          Activer le transfert de MAC
        </label>
        <p className="muted">État actuel : {macOn ? "activé" : "désactivé"}.</p>
        <label className="field">
          Transferts par ligne et par an
          <input name="yearlyLimit" type="number" min={1} defaultValue={macRules.yearly} />
        </label>
        <label className="field">
          Délai entre deux transferts (heures)
          <input name="cooldownHours" type="number" min={0} defaultValue={macRules.cooldown} />
        </label>
        <label className="field">
          Exceptions par 1 000 lignes actives et par mois
          <input name="exceptionPerThousand" type="number" min={0} defaultValue={macRules.exceptions} />
        </label>
        <h3>Par grossiste</h3>
        <p className="muted">Un grossiste peut suivre le panneau, ou être activé ou désactivé à part. Ses mini-grossistes suivent le même choix.</p>
        {grossistes.map((row) => (
          <label key={row.id} className="field">
            {row.name}
            <select name={`grossiste-${row.id}`} defaultValue={row.enabled == null ? "inherit" : row.enabled ? "on" : "off"}>
              <option value="inherit">Suivre le panneau</option>
              <option value="on">Activé</option>
              <option value="off">Désactivé</option>
            </select>
          </label>
        ))}
        <button className="btn" type="submit">Enregistrer le transfert de MAC</button>
      </form>
      <form action="/admin/settings" method="get" style={{ marginTop: 12 }}>
        <input type="hidden" name="test" value="1" />
        <button className="btn secondary" type="submit">
          {t.test}
        </button>
      </form>
      {result ? <p>{result.message}</p> : null}
      <p className="muted">
        Ces réglages restent sur ce serveur. {platformDefault.panelUrl ? "Un panneau par défaut est disponible pour le super-admin." : "Sans URL et clé propres, l'adaptateur d'exemple reste actif."}
      </p>
    </>
  );
}
