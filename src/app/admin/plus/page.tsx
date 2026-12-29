import Link from "next/link";
import { getDict } from "@/lib/i18n";
import { getSessionUser } from "@/lib/auth";
import { tenantMacTransferOn } from "@/lib/mac-access";

export default async function AdminPlus() {
  const { t } = await getDict();
  const user = await getSessionUser();
  const macOn = await tenantMacTransferOn(user?.tenantId ?? null);
  const links = [
    ["/admin/chiffres", t.dashboard],
    ["/admin/payments", t.payments],
    ["/admin/relances", t.followup],
    ["/admin/ventes", t.salesDetail],
    ["/admin/chaines", t.channels],
    ["/admin/clients-proteges", t.protectedClients],
    ["/admin/accounts", t.accounts],
    ["/admin/tickets", "Tickets"],
    ["/simulateur", "Simulateur IA Player"],
    ...(macOn ? [["/admin/transferts", "Transferts MAC"]] : []),
    ["/admin/pricing", t.pricing],
    ["/admin/bonuses", t.bonuses],
    ["/admin/demandes", t.creditRequests],
    ["/admin/journal", t.journal],
    ["/admin/securite", t.security],
    ["/admin/assistant", t.assistant],
    ["/admin/previsions", t.forecasts],
    ["/admin/rappels", t.reminders],
    ["/admin/classement", t.leaderboard],
    ["/admin/marque", t.brand],
    ["/admin/settings", t.settings],
  ];
  return (
    <>
      <h1>{t.more}</h1>
      <div className="grid">
        {links.map(([href, label]) => (
          <Link key={href} className="card" href={href}>
            {label}
          </Link>
        ))}
      </div>
    </>
  );
}
