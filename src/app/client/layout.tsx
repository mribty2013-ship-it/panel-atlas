import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { Shell } from "@/components/shell";

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user || user.role !== "customer") redirect("/connexion");
  const { t } = await getDict();
  return (
    <Shell user={user} t={t} nav={[{ href: "/client", label: t.myAccount }]}>
      {children}
    </Shell>
  );
}
