import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { activeStats, balanceOwed, monthBill, ownMonthVolume } from "@/lib/billing";
import { followCounts } from "@/lib/followup";
import { overdueState } from "@/lib/rules";
import { sellerStats } from "@/lib/stats";
import { refreshNotifications } from "@/lib/notify";
import { Stat } from "@/components/shell";

export default async function ResellerHome() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const id = user!.resellerId!;
  await refreshNotifications({
    id: user!.id,
    role: user!.role,
    resellerId: id,
    parentResellerId: user!.parentResellerId,
  });
  const period = currentPeriod();
  const bill = await monthBill(id, period);
  const own = await ownMonthVolume(id, period);
  const stats = await activeStats(id);
  const owed = await balanceOwed(id);
  const credits = (await sql<{ credit_balance: number }>("select credit_balance from resellers where id = $1", [id]))[0];
  const follow = await followCounts(user!.parentResellerId ? "mini" : "grossiste", id);
  const overdue = await overdueState(id);
  const perf = await sellerStats(id);
  return (
    <>
      <h1>{user!.parentResellerId ? t.mini : t.grossiste}</h1>
      {overdue.blocked ? <div className="banner">{t.overdueBlock}</div> : overdue.warn ? <div className="banner">{t.overdueWarn}</div> : null}
      <div className="grid stats">
        <Stat label={t.volumeMonth} value={formatInt(bill.sales, locale)} />
        <Stat label={t.ownSales} value={formatInt(own.sales, locale)} />
        <Stat label={t.soon} value={formatInt(follow.soon, locale)} />
        <Stat label={t.expired} value={formatInt(follow.expired, locale)} />
        <Stat label={t.active} value={formatInt(stats.active, locale)} />
        <Stat label={t.credits} value={formatInt(credits?.credit_balance ?? 0, locale)} />
        <Stat label={t.owed} value={formatMad(owed, locale)} />
        <Stat label={t.conversion} value={`${perf.conversion.toFixed(0)} %`} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.target}</h2>
        <p>
          {formatInt(perf.sales, locale)} / {formatInt(perf.target, locale)}
        </p>
        <div className="bar" style={{ height: 12, width: "100%" }}>
          <div className="bar" style={{ height: 12, width: `${perf.progress}%` }} />
        </div>
        <p>
          {t.renewalRate}: {perf.renewalRate.toFixed(1)} %
        </p>
        <p>
          {t.churn}: {perf.churn.toFixed(0)} %
        </p>
        <p>
          {t.active}: {perf.activeRate.toFixed(0)} %
        </p>
        <p>
          {t.growth}: {perf.growth.toFixed(0)} %
        </p>
      </div>
    </>
  );
}
