import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { ShareLink } from "@/components/share-link";

export default async function StoreAdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getSessionUser();
  const { t } = await getDict();
  const query = await searchParams;
  const token = (await sql<{ signup_token: string }>("select signup_token from resellers where id = $1", [user!.resellerId]))[0];
  const jar = await cookies();
  const once = jar.get("store_access_once")?.value ?? "";
  const accesses = await sql<{
    id: string;
    kind: string;
    label: string | null;
    expires_at: string;
    revoked_at: string | null;
  }>(
    `select id, kind, label, expires_at::text, revoked_at::text
     from store_accesses where reseller_id = $1 and tenant_id = $2
     order by created_at desc limit 40`,
    [user!.resellerId, user!.tenantId],
  );
  const requests = await sql<{
    id: string;
    customer_name: string;
    device_mac: string | null;
    plan_name: string;
    status: string;
  }>(
    `select r.id, s.customer_name, s.device_mac, p.name_fr as plan_name, r.status
     from store_renewal_requests r
     join subscriptions s on s.id = r.subscription_id
     join plans p on p.id = r.plan_id
     where r.reseller_id = $1 and r.tenant_id = $2
     order by r.created_at desc limit 30`,
    [user!.resellerId, user!.tenantId],
  );
  const onceKind = once.startsWith("code:") ? "code" : once.startsWith("link:") ? "link" : "";
  const onceSecret = onceKind ? once.slice(onceKind.length + 1) : "";
  const storePath = token ? `/b/${token.signup_token}` : "";
  const personalPath = onceKind === "link" && storePath ? `${storePath}?acces=${onceSecret}` : "";
  return (
    <>
      <h1>{t.store}</h1>
      <div className="card">
        <p className="muted">La boutique est fermée. Un client entre seulement avec un lien ou un code que vous créez, pour une durée limitée.</p>
        {storePath ? (
          <>
            <p className="muted">Adresse de la boutique, à donner avec un code :</p>
            <ShareLink path={storePath} label="Copier" whatsapp="WhatsApp" />
          </>
        ) : null}
        {query.error ? <p className="error">Validation impossible. Vérifiez les crédits.</p> : null}
        {onceSecret ? (
          <div className="done">
            {onceKind === "code" ? (
              <p>Code à transmettre une seule fois : <b>{onceSecret}</b></p>
            ) : (
              <>
                <p>Lien personnel, affiché une seule fois :</p>
                <ShareLink path={personalPath} label="Copier" whatsapp="WhatsApp" />
              </>
            )}
          </div>
        ) : null}
        <form action="/api/reseller/store-access" method="post">
          <label className="field">Type
            <select name="kind" defaultValue="link">
              <option value="link">Lien personnel</option>
              <option value="code">Code</option>
            </select>
          </label>
          <label className="field">Durée (jours)<input name="days" type="number" min={1} max={90} defaultValue={7} /></label>
          <label className="field">Note<input name="label" maxLength={80} /></label>
          <button className="btn" type="submit">Créer un accès</button>
        </form>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Accès</h2>
        {accesses.length === 0 ? <p className="muted">Aucun accès.</p> : null}
        {accesses.map((row) => {
          const live = !row.revoked_at && new Date(row.expires_at).getTime() > Date.now();
          return (
            <div key={row.id} className="row" style={{ marginBottom: 8 }}>
              <span>{row.kind === "code" ? "Code" : "Lien"} · {row.label || "sans note"} · {live ? `jusqu'au ${row.expires_at.slice(0, 10)}` : row.revoked_at ? "révoqué" : "expiré"}</span>
              {live ? (
                <form action="/api/reseller/store-access" method="post">
                  <input type="hidden" name="action" value="revoke" />
                  <input type="hidden" name="id" value={row.id} />
                  <button className="btn secondary" type="submit">Révoquer</button>
                </form>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Demandes de renouvellement</h2>
        <p className="muted">Les crédits ne sont débités qu&apos;après votre validation.</p>
        {requests.length === 0 ? <p className="muted">Aucune demande.</p> : null}
        {requests.map((row) => (
          <div key={row.id} className="row" style={{ marginBottom: 8 }}>
            <span>{row.customer_name} · {row.device_mac ?? "ligne"} · {row.plan_name} · {row.status === "pending" ? "en attente" : row.status === "approved" ? "validé" : "refusé"}</span>
            {row.status === "pending" ? (
              <>
                <form action="/api/reseller/store-renewals" method="post">
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="decision" value="approved" />
                  <button className="btn" type="submit">Valider</button>
                </form>
                <form action="/api/reseller/store-renewals" method="post">
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="decision" value="rejected" />
                  <button className="btn secondary" type="submit">Refuser</button>
                </form>
              </>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}
