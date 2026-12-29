import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { sellerStats } from "@/lib/stats";
import { cookies } from "next/headers";

export default async function TrialsPage({ searchParams }: { searchParams: Promise<{ error?: string; created?: string }> }) {
  const user = await getSessionUser();
  const { t } = await getDict();
  const params = await searchParams;
  const receiptRaw = (await cookies()).get("trial_receipt")?.value;
  const receipt = receiptRaw ? (JSON.parse(receiptRaw) as { login: string; pass: string }) : null;
  const perf = await sellerStats(user!.resellerId!);
  const plan = (await sql<{ id: string }>("select id from plans where code = 'm1'"))[0];
  const rows = await sql<{ id: string; customer_name: string; line_username: string; expires_at: string; is_trial: boolean }>(
    `select id, customer_name, line_username, expires_at::text, is_trial
     from subscriptions
     where reseller_id = $1 and (is_trial or trial_converted_at is not null)
     order by created_at desc limit 30`,
    [user!.resellerId],
  );
  return (
    <>
      <h1>{t.trials}</h1>
      <p className="muted">{t.conversion}: {perf.conversion.toFixed(0)} % ({perf.converted}/{perf.trials})</p>
      {params.error ? <p className="error">{params.error}</p> : null}
      {params.created && receipt ? <p>{t.lineUser}: {receipt.login} · {t.trialPass}: {receipt.pass}</p> : null}
      <form className="card" action="/api/reseller/trial" method="post">
        <label className="field">{t.name}<input name="name" required /></label>
        <label className="field">{t.phone}<input name="phone" /></label>
        <button className="btn" type="submit">{t.newTrial}</button>
      </form>
      <div className="card table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead><tr><th>{t.name}</th><th>{t.lineUser}</th><th>{t.expiry}</th><th></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.customer_name}</td>
                <td>{row.line_username}</td>
                <td>{row.expires_at.slice(0, 16).replace("T", " ")}</td>
                <td>
                  {row.is_trial && plan ? (
                    <form action="/api/reseller/trial-convert" method="post">
                      <input type="hidden" name="subscriptionId" value={row.id} />
                      <input type="hidden" name="planId" value={plan.id} />
                      <button className="btn" type="submit">{t.convert}</button>
                    </form>
                  ) : t.paidStatus}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
