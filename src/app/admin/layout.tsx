import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { Shell } from "@/components/shell";
import { pollHealthIfDue } from "@/lib/health";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin" || user.isPlatform || !user.tenantId) redirect(user?.isPlatform ? "/plateforme" : "/connexion");
  await pollHealthIfDue(user.tenantId);
  const { t } = await getDict();
  return (
    <Shell
      user={user}
      t={t}
      nav={[
        { href: "/admin", label: "Atlas" },
        { href: "/admin/carte", label: "Carte" },
        { href: "/admin/pulse", label: "Pulse" },
        { href: "/admin/resellers", label: t.network },
        { href: "/admin/plus", label: t.more },
      ]}
    >
      {children}
    </Shell>
  );
}
