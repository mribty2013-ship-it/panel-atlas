import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { forecastGrossistes, renewalRisks } from "@/lib/predict";
import { formatInt, formatMad } from "@/lib/period";

export default async function ForecastPage() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const forecasts = await forecastGrossistes(user?.tenantId ?? null);
  const risks = await renewalRisks(user?.tenantId ?? null, null);
  return (
    <>
      <h1>{t.forecasts}</h1>
      <div className="grid">
        {forecasts.map((row) => (
          <article className="card" key={row.id}>
            <b>{row.name}</b>
            <p>Mois prochain: {formatInt(row.nextVolume, locale)} · {formatMad(row.nextRevenue, locale)}</p>
            <p className="muted">Bonus suggéré {formatMad(row.suggestedBonus, locale)} · {row.suggestedTier}</p>
          </article>
        ))}
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Risque de départ</h2>
        <ul>
          {risks.slice(0, 12).map((row) => (
            <li key={row.id}>{row.name} · {row.score} · {row.reason}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
