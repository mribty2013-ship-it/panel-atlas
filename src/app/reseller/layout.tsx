import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { Shell } from "@/components/shell";
import { pollHealthIfDue } from "@/lib/health";

export default async function ResellerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user || user.role !== "reseller" || !user.resellerId) redirect("/connexion");
  await pollHealthIfDue(user.tenantId);
  const { t } = await getDict();
  const nav = [
    { href: "/reseller", label: "Atlas" },
    { href: "/reseller/clients", label: t.clients },
    { href: "/reseller/carte", label: "Carte" },
    { href: "/reseller/pulse", label: "Pulse" },
    { href: "/reseller/plus", label: t.more },
  ];
  return (
    <Shell user={user} t={t} nav={nav}>
      {children}
    </Shell>
  );
}
