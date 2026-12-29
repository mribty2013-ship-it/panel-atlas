import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { getSessionUser } from "@/lib/auth";
import { macTransferEnabled } from "@/lib/mac-access";
import { classicLinesEnabled } from "@/lib/classic-lines";

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ error?: string; classic?: string }> }) {
  const { t, locale } = await getDict();
  const user = await getSessionUser();
  const params = await searchParams;
  const classic = await classicLinesEnabled(user?.tenantId);
  if (!classic || params.classic !== "1") redirect("/reseller/appareils");
  const macOn = await macTransferEnabled(user?.tenantId ?? null, user?.resellerId);
  const plans = await sql<{ id: string; name_fr: string; name_ar: string; months: number }>(
    "select id, name_fr, name_ar, months from plans where active = true order by sort_order",
  );
  return (
    <>
      <h1>Ligne classique</h1>
      <p className="muted">Option avancée. Le parcours normal est l&apos;activation d&apos;un appareil IA Player.</p>
      {params.error ? <p className="error">{params.error === "credits" ? t.insufficient : params.error}</p> : null}
      <form className="card" action="/api/reseller/clients" method="post">
        <label className="field">{t.name}<input name="name" required /></label>
        <label className="field">{t.phone}<input name="phone" /></label>
        <label className="field">E-mail<input name="email" type="email" /></label>
        <label className="field">{t.loginId}<input name="login" required /></label>
        <label className="field">{t.password}<input name="password" type="password" minLength={8} required /></label>
        <label className="field">
          {t.plan}
          <select name="planId" required>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>{locale === "ar" ? plan.name_ar : plan.name_fr}</option>
            ))}
          </select>
        </label>
        {macOn ? (
          <>
            <label className="field">MAC (optionnel)<input name="deviceMac" placeholder="XX:XX:XX:XX:XX:XX" /></label>
            <label className="field">Clé appareil (optionnel)<input name="deviceKey" /></label>
          </>
        ) : null}
        <button className="btn" type="submit">{t.save}</button>
      </form>
    </>
  );
}
