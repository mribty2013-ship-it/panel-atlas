import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { unreadCount } from "@/lib/notify";
import { macTransferEnabled } from "@/lib/mac-access";

export default async function ResellerPlus() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const unread = await unreadCount(user!.id);
  const macOn = await macTransferEnabled(user!.tenantId, user!.resellerId);
  const links = [
    ["/reseller/chiffres", t.dashboard],
    ["/reseller/relances", t.followup],
    ["/reseller/releve", t.statement],
    ["/reseller/fournisseur", t.supplier],
    ["/reseller/sante", t.health],
    ["/reseller/tickets", "Tickets"],
    ...(macOn ? [["/reseller/transferts", "Transferts MAC"]] : []),
    ["/reseller/appareils", "Activer un appareil"],
    ["/simulateur", "Simulateur IA Player"],
    ["/reseller/clients/new", t.newClient],
    ["/reseller/essais", t.trials],
    ["/reseller/lien", t.link],
    ["/reseller/credits", t.creditRequests],
    ["/reseller/notifications", `${t.notifications}${unread ? ` (${unread})` : ""}`],
    ["/reseller/assistant", t.assistant],
    ["/reseller/acheter", t.buyCredits],
    ["/reseller/boutique", t.store],
    ["/reseller/securite", t.security],
  ];
  if (!user?.parentResellerId) {
    links.splice(2, 0, ["/reseller/minis", t.minis], ["/reseller/paiements", t.payments]);
  }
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
