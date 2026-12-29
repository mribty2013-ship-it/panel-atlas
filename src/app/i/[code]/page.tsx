import { cookies } from "next/headers";
import Link from "next/link";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { resellerBySignupToken } from "@/lib/ownership";
import { classicLinesEnabled } from "@/lib/classic-lines";
import { PlayerInstall } from "@/components/player-install";
import { MacScanField } from "@/components/mac-scan-field";

export default async function SignupPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const { t, locale } = await getDict();
  const receiptRaw = (await cookies()).get("signup_receipt")?.value;
  let receipt: { login?: string; user?: string; pass?: string } = {};
  if (receiptRaw) {
    try {
      receipt = JSON.parse(receiptRaw) as { login?: string; user?: string; pass?: string };
    } catch {
      receipt = {};
    }
  }
  const reseller = await resellerBySignupToken(code);
  const classic = await classicLinesEnabled(reseller?.tenant_id);
  const plans = await sql<{ id: string; name_fr: string; name_ar: string }>(
    "select id, name_fr, name_ar from plans where active = true order by sort_order",
  );
  if (!reseller) {
    return (
      <div className="login-page">
        <div className="card login-card">
          <h1>{t.app}</h1>
          <p>{t.noLine}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="login-page">
      <div className="card login-card">
        <h1>{reseller.name}</h1>
        {query.error ? <p className="error">{query.error === "credits" ? t.insufficient : query.error}</p> : null}
        {query.ok === "mac" ? (
          <p className="done">MAC envoyé à votre revendeur. Laissez IA Player ouvert : il se débloque après l&apos;activation.</p>
        ) : query.ok ? (
          <div>
            <p>{t.created}</p>
            <p>{t.loginId}: {receipt.login}</p>
            <p>{t.lineUser}: {receipt.user}</p>
            <p>{t.linePass}: {receipt.pass}</p>
            <Link className="btn" href="/connexion">{t.login}</Link>
          </div>
        ) : (
          <>
            <PlayerInstall />
            <form action="/api/signup" method="post">
              <input type="hidden" name="code" value={code} />
              <MacScanField name="mac" />
              <label className="field">{t.name}<input name="name" /></label>
              <label className="field">{t.phone}<input name="phone" /></label>
              <button className="btn" type="submit">Envoyer mon MAC</button>
            </form>
            {classic ? (
              <details style={{ marginTop: 16 }}>
                <summary>Option avancée</summary>
                <form action="/api/signup" method="post">
                  <input type="hidden" name="code" value={code} />
                  <input type="hidden" name="mode" value="classic" />
                  <label className="field">
                    {t.choosePlan}
                    <select name="planId" required>
                      {plans.map((plan) => (
                        <option key={plan.id} value={plan.id}>{locale === "ar" ? plan.name_ar : plan.name_fr}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">{t.name}<input name="name" required /></label>
                  <label className="field">{t.phone}<input name="phone" /></label>
                  <label className="field">{t.loginId}<input name="login" required /></label>
                  <label className="field">{t.password}<input name="password" type="password" minLength={8} required /></label>
                  <button className="btn secondary" type="submit">{t.createAccount}</button>
                </form>
              </details>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
