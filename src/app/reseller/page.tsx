import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { balanceOwed } from "@/lib/billing";
import { formatInt, formatMad } from "@/lib/period";
import { refreshNotifications } from "@/lib/notify";
import { overdueState } from "@/lib/rules";
import { CommandDeck } from "@/components/command-deck";
import { DailyStory } from "@/components/daily-story";
import { LivePulse } from "@/components/live-pulse";
import Link from "next/link";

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
  const overdue = await overdueState(id);
  const owed = await balanceOwed(id);
  const yesterday = (
    await sql<{ n: string }>(
      `select coalesce(sum(units), 0)::text as n from sale_events
       where reseller_id = $1
         and sold_at >= (((now() at time zone 'Africa/Casablanca')::date - 1)::timestamp AT TIME ZONE 'Africa/Casablanca')
         and sold_at < ((now() at time zone 'Africa/Casablanca')::date::timestamp AT TIME ZONE 'Africa/Casablanca')`,
      [id],
    )
  )[0];
  const expiring = (
    await sql<{ n: string }>(
      `select count(*)::text as n from subscriptions
       where reseller_id = $1 and status = 'active'
         and expires_at >= ((now() at time zone 'Africa/Casablanca')::date::timestamp AT TIME ZONE 'Africa/Casablanca')
         and expires_at < (((now() at time zone 'Africa/Casablanca')::date + 1)::timestamp AT TIME ZONE 'Africa/Casablanca')`,
      [id],
    )
  )[0];
  return (
    <>
      <DailyStory
        sales={formatInt(Number(yesterday?.n ?? 0), locale)}
        expiring={formatInt(Number(expiring?.n ?? 0), locale)}
        owed={formatMad(owed, locale)}
        tip={Number(expiring?.n ?? 0) > 0 ? "Relancez les appareils qui expirent aujourd'hui." : "Proposez un essai aux clients calmes."}
      />
      {overdue.blocked ? <div className="banner">{t.overdueBlock}</div> : overdue.warn ? <div className="banner">{t.overdueWarn}</div> : null}
      <p><Link className="btn" href="/reseller/appareils">Activer un appareil IA Player</Link></p>
      <div className="home-split">
        <CommandDeck locale={locale} />
        <div className="grid">
          <LivePulse />
          <Link className="muted" href="/reseller/chiffres">Chiffres détaillés</Link>
        </div>
      </div>
    </>
  );
}
