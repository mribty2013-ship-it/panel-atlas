import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { getSessionUser } from "@/lib/auth";
import { macTransferEnabled } from "@/lib/mac-access";

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { t, locale } = await getDict();
  const user = await getSessionUser();
  const macOn = await macTransferEnabled(user?.tenantId ?? null, user?.resellerId);
  const error = (await searchParams).error;
  const plans = await sql<{ id: string; name_fr: string; name_ar: string; months: number }>(
    "select id, name_fr, name_ar, months from plans where active = true order by sort_order",
  );
  return (
    <>
      <h1>{t.newClient}</h1>
      {error ? <p className="error">{error === "credits" ? t.insufficient : error}</p> : null}
      <form className="card" action="/api/reseller/clients" method="post">
        <label className="field">
          {t.name}
          <input name="name" required />
        </label>
        <label className="field">
          {t.phone}
          <input name="phone" />
        </label>
        <label className="field">
          E-mail
          <input name="email" type="email" />
        </label>
        <label className="field">
          {t.loginId}
          <input name="login" required />
        </label>
        <label className="field">
          {t.password}
          <input name="password" type="password" minLength={8} required />
        </label>
        <label className="field">
          {t.plan}
          <select name="planId" required>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {locale === "ar" ? plan.name_ar : plan.name_fr}
              </option>
            ))}
          </select>
        </label>
        {macOn ? (
          <>
            <label className="field">
              MAC (optionnel)
              <input name="deviceMac" placeholder="XX:XX:XX:XX:XX:XX" />
            </label>
            <label className="field">
              Clé appareil (optionnel)
              <input name="deviceKey" />
            </label>
          </>
        ) : null}
        <button className="btn" type="submit">
          {t.save}
        </button>
      </form>
    </>
  );
}
