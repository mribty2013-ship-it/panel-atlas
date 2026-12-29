import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { monthBill } from "@/lib/billing";
import { Stat } from "@/components/shell";

export default async function SalesDetail({
  searchParams,
}: {
  searchParams: Promise<{ mois?: string; jour?: string; grossiste?: string; mini?: string; q?: string }>;
}) {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const params = await searchParams;
  const month = params.mois && /^\d{4}-\d{2}$/.test(params.mois) ? params.mois : currentPeriod();
  const day = params.jour && /^\d{4}-\d{2}-\d{2}$/.test(params.jour) ? params.jour : "";
  const grossiste = params.grossiste ?? "";
  const mini = params.mini ?? "";
  const q = params.q?.trim() ?? "";
  const rows = await sql<{
    sold_at: string;
    kind: string;
    units: number;
    customer: string | null;
    line: string | null;
    seller: string;
    parent: string | null;
  }>(
    `select e.sold_at::text, e.kind, e.units, s.customer_name as customer, coalesce(s.device_mac, s.line_username) as line,
            u.name as seller, p.name as parent
     from sale_events e
     join resellers r on r.id = e.reseller_id
     join users u on u.id = r.user_id
     left join resellers pr on pr.id = r.parent_reseller_id
     left join users p on p.id = pr.user_id
     left join subscriptions s on s.id = e.subscription_id
     where r.tenant_id = $1
       and to_char(e.sold_at at time zone 'Africa/Casablanca', 'YYYY-MM') = $2
       and ($3 = '' or (e.sold_at at time zone 'Africa/Casablanca')::date = $3::date)
       and ($4 = '' or r.id::text = $4 or r.parent_reseller_id::text = $4)
       and ($5 = '' or r.id::text = $5)
       and ($6 = '' or s.customer_name ilike '%' || $6 || '%' or s.line_username ilike '%' || $6 || '%' or coalesce(s.device_mac, '') ilike '%' || $6 || '%')
     order by e.sold_at desc
     limit 80`,
    [user?.tenantId, month, day, grossiste, mini, q],
  );
  const sellers = await sql<{ id: string; name: string; parent: string | null }>(
    `select r.id, u.name, r.parent_reseller_id as parent from resellers r join users u on u.id = r.user_id
     where r.tenant_id = $1 order by u.name`,
    [user?.tenantId],
  );
  const grossistes = sellers.filter((s) => !s.parent);
  const summaries = [];
  for (const seller of grossistes) {
    const bill = await monthBill(seller.id, month);
    summaries.push({ name: seller.name, sales: bill.sales, gross: bill.gross });
  }
  const totalSales = summaries.reduce((sum, row) => sum + row.sales, 0);
  const totalGross = summaries.reduce((sum, row) => sum + row.gross, 0);
  const exportHref = `/api/admin/sales-export?mois=${month}&jour=${day}&grossiste=${grossiste}&mini=${mini}&q=${encodeURIComponent(q)}`;
  return (
    <>
      <h1>{t.salesDetail}</h1>
      <div className="grid stats">
        <Stat label={t.volumeMonth} value={formatInt(totalSales, locale)} />
        <Stat label={t.revenue} value={formatMad(totalGross, locale)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.grossiste}</h2>
        <ul>
          {summaries.map((row) => (
            <li key={row.name}>
              {row.name}: {formatInt(row.sales, locale)} · {formatMad(row.gross, locale)}
            </li>
          ))}
        </ul>
      </div>
      <form className="card" method="get" style={{ marginTop: 12 }}>
        <label className="field">
          Mois
          <input name="mois" type="month" defaultValue={month} />
        </label>
        <label className="field">
          Jour
          <input name="jour" type="date" defaultValue={day} />
        </label>
        <label className="field">
          {t.grossiste}
          <select name="grossiste" defaultValue={grossiste}>
            <option value="">{t.none}</option>
            {grossistes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t.mini}
          <select name="mini" defaultValue={mini}>
            <option value="">{t.none}</option>
            {sellers
              .filter((s) => s.parent)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          {t.search}
          <input name="q" defaultValue={q} />
        </label>
        <button className="btn" type="submit">
          {t.search}
        </button>
        <a className="btn secondary" href={exportHref}>
          {t.exportCsv}
        </a>
      </form>
      <p className="muted">{formatInt(rows.length, locale)} ventes affichées</p>
      <div className="grid">
        {rows.map((row, index) => (
          <article className="card" key={`${row.sold_at}-${index}`}>
            <b>{row.customer ?? "—"}</b>
            <div className="muted">
              {row.line} · {row.kind === "renew" ? "Renouvellement" : "Nouvelle vente"} · {row.units} mois
            </div>
            <div className="muted">{row.parent ? `${row.parent} → ${row.seller}` : row.seller}</div>
            <div className="muted">{row.sold_at.slice(0, 16).replace("T", " ")}</div>
          </article>
        ))}
      </div>
    </>
  );
}
