import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod } from "@/lib/period";
import { refreshBonusAwards } from "@/lib/billing";
import { getSessionUser } from "@/lib/auth";

export default async function BonusesPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const period = currentPeriod();
  await refreshBonusAwards(period, user?.tenantId ?? null);
  const rules = await sql<{ id: string; name: string; kind: string; threshold: string; reward_kind: string; reward_value: string }>(
    "select id, name, kind, threshold::text, reward_kind, reward_value::text from bonus_rules where tenant_id = $1 order by name",
    [user?.tenantId],
  );
  const bonusTiers = await sql<{ min_volume: number; bonus_mad: string; label: string }>(
    "select min_volume, bonus_mad::text, label from volume_bonus_tiers where owner_reseller_id is null and tenant_id = $1 order by min_volume",
    [user?.tenantId],
  );
  const awards = await sql<{
    id: string;
    reseller: string;
    rule: string;
    qualified: boolean;
    metric_value: string;
    status: string;
  }>(
    `select a.id, u.name as reseller, r.name as rule, a.qualified, a.metric_value::text, a.status
     from bonus_awards a
     join bonus_rules r on r.id = a.rule_id
     join resellers rs on rs.id = a.reseller_id
     join users u on u.id = rs.user_id
     where a.period = $1 and rs.tenant_id = $2
     order by u.name, r.name`,
    [period, user?.tenantId],
  );
  return (
    <>
      <h1>{t.bonuses}</h1>
      <p className="muted">{t.bonusHint}</p>
      <div className="card">
        <h2>{t.bonusGive}</h2>
        <ul>
          {bonusTiers.map((tier) => (
            <li key={tier.min_volume}>{tier.label}: {tier.min_volume} → {tier.bonus_mad} DH</li>
          ))}
        </ul>
        <form action="/api/admin/bonus-tiers" method="post">
          <label className="field">{t.minVolume}<input name="minVolume" type="number" min={0} required /></label>
          <label className="field">{t.amount}<input name="bonus" type="number" step="0.01" min={0} required /></label>
          <label className="field">{t.tier}<input name="label" required /></label>
          <button className="btn" type="submit">{t.save}</button>
        </form>
      </div>
      <div className="card">
        <ul>
          {rules.map((rule) => (
            <li key={rule.id}>
              {rule.name} · {rule.kind === "volume" ? t.volumeRule : t.activeRule} ≥ {rule.threshold} · {rule.reward_kind === "credits" ? t.rewardCredits : rule.reward_kind === "percent" ? t.rewardPercent : t.rewardFixed} {rule.reward_value}
            </li>
          ))}
        </ul>
        <form action="/api/admin/bonuses" method="post">
          <label className="field">
            {t.ruleName}
            <input name="name" required />
          </label>
          <label className="field">
            {t.ruleKind}
            <select name="kind" defaultValue="volume">
              <option value="volume">{t.volumeRule}</option>
              <option value="active_rate">{t.activeRule}</option>
            </select>
          </label>
          <label className="field">
            {t.threshold}
            <input name="threshold" type="number" step="0.01" required />
          </label>
          <label className="field">
            {t.rewardKind}
            <select name="rewardKind" defaultValue="credits">
              <option value="credits">{t.rewardCredits}</option>
              <option value="percent">{t.rewardPercent}</option>
              <option value="fixed_mad">{t.rewardFixed}</option>
            </select>
          </label>
          <label className="field">
            {t.amount}
            <input name="rewardValue" type="number" step="0.01" required />
          </label>
          <button className="btn" type="submit">
            {t.save}
          </button>
        </form>
      </div>
      <div className="card table-wrap" style={{ marginTop: 12 }}>
        <h2>
          {period}
        </h2>
        <table>
          <thead>
            <tr>
              <th>{t.resellers}</th>
              <th>{t.ruleName}</th>
              <th>{t.threshold}</th>
              <th>{t.status}</th>
              <th>{t.actions}</th>
            </tr>
          </thead>
          <tbody>
            {awards.map((award) => (
              <tr key={award.id}>
                <td>{award.reseller}</td>
                <td>{award.rule}</td>
                <td>
                  {award.qualified ? t.qualified : t.notQualified} ({award.metric_value})
                </td>
                <td>{award.status === "granted" ? t.granted : award.status === "rejected" ? t.rejected : t.pending}</td>
                <td>
                  {award.status === "pending" && award.qualified ? (
                    <div className="row">
                      <form action="/api/admin/bonus-award" method="post">
                        <input type="hidden" name="id" value={award.id} />
                        <input type="hidden" name="decision" value="granted" />
                        <button className="btn" type="submit">
                          {t.grant}
                        </button>
                      </form>
                      <form action="/api/admin/bonus-award" method="post">
                        <input type="hidden" name="id" value={award.id} />
                        <input type="hidden" name="decision" value="rejected" />
                        <button className="btn secondary" type="submit">
                          {t.reject}
                        </button>
                      </form>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
