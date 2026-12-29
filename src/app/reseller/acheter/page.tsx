import { getDict } from "@/lib/i18n";
import { paymentMode } from "@/lib/checkout";
import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function BuyCreditsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getSessionUser();
  const { t } = await getDict();
  const mode = paymentMode();
  const error = (await searchParams).error === "1";
  const orders = await sql<{ id: string; credits: number | null; amount_mad: string; method: string; status: string }>(
    `select id, credits, amount_mad::text, method, status from payment_orders
     where reseller_id = $1 order by created_at desc limit 10`,
    [user!.resellerId],
  );
  return (
    <>
      <h1>{t.buyCredits}</h1>
      <p className="muted">
        {mode.mock
          ? "Mode démonstration: le paiement est simulé."
          : "Les crédits sont ajoutés après confirmation du paiement ou accord du propriétaire."}
      </p>
      {error ? <p className="muted">Ce moyen de paiement n&apos;est pas disponible.</p> : null}
      <form className="card" action="/api/checkout" method="post">
        <input type="hidden" name="kind" value="credits" />
        <label className="field">Crédits<input name="credits" type="number" min={1} defaultValue={10} required /></label>
        <label className="field">{t.method}
          <select name="method" defaultValue={mode.mock ? "mock" : "transfer"}>
            {mode.mock ? <option value="mock">Démonstration</option> : null}
            <option value="transfer">Virement</option>
            {mode.usdt ? <option value="usdt">USDT</option> : null}
            {mode.cmi ? <option value="cmi">CMI</option> : null}
          </select>
        </label>
        <button className="btn" type="submit">{t.buyCredits}</button>
      </form>
      <div className="card" style={{ marginTop: 12 }}>
        <ul>
          {orders.map((order) => (
            <li key={order.id}>{order.credits} crédits · {order.amount_mad} DH · {order.method} · {order.status === "paid" ? "Payé" : order.status === "rejected" ? "Refusé" : "En attente"}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
