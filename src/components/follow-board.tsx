import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { followList, whatsappRenewalUrl, type FollowFilter } from "@/lib/followup";
import { formatInt } from "@/lib/period";

export async function FollowBoard({
  kind,
  resellerId,
  filter,
  query,
  basePath,
  renewAction,
  tenantId = null,
}: {
  kind: "admin" | "grossiste" | "mini";
  resellerId: string | null;
  filter: FollowFilter;
  query: string;
  basePath: string;
  renewAction: string;
  tenantId?: string | null;
}) {
  const { t, locale } = await getDict();
  const rows = await followList(kind, resellerId, filter, query, tenantId);
  const plan = (await sql<{ id: string }>("select id from plans where code = 'm1' limit 1"))[0];
  const filters: { id: FollowFilter; label: string }[] = [
    { id: "soon", label: t.soon },
    { id: "expired", label: t.expired },
    { id: "active", label: t.active },
  ];
  return (
    <>
      <div className="row">
        {filters.map((item) => (
          <a key={item.id} className={item.id === filter ? "btn" : "btn secondary"} href={`${basePath}?filtre=${item.id}`}>
            {item.label}
          </a>
        ))}
      </div>
      <form className="row" method="get" style={{ marginTop: 10 }}>
        <input type="hidden" name="filtre" value={filter} />
        <input name="q" defaultValue={query} placeholder={t.search} />
        <button className="btn secondary" type="submit">
          {t.search}
        </button>
      </form>
      <p className="muted" style={{ marginTop: 12 }}>
        {formatInt(rows.length, locale)} {t.clients}
      </p>
      <div className="grid">
        {rows.map((row) => {
          const wa = whatsappRenewalUrl(row.customer_phone, row.customer_name, row.expires_at);
          return (
            <div className="card" key={row.id}>
              <b>{row.customer_name}</b>
              <div className="muted">{row.line_username}</div>
              <div className="muted">
                {row.customer_phone} · {row.seller}
              </div>
              <div className="muted">
                {t.expiry}: {row.expires_at.slice(0, 10)}
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                {wa ? (
                  <a className="btn secondary" href={wa} target="_blank" rel="noreferrer">
                    {t.whatsapp}
                  </a>
                ) : null}
                {filter !== "active" && plan ? (
                  <form action={renewAction} method="post">
                    <input type="hidden" name="subscriptionId" value={row.id} />
                    <input type="hidden" name="planId" value={plan.id} />
                    <input type="hidden" name="back" value={`${basePath}?filtre=${filter}`} />
                    <button className="btn" type="submit">
                      {t.renewed}
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
