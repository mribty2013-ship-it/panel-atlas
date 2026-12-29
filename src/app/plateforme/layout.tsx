import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { Shell } from "@/components/shell";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user?.isPlatform) redirect("/connexion");
  const { t } = await getDict();
  return (
    <Shell user={user} t={t} nav={[{ href: "/plateforme", label: "Locataires" }]}>
      {children}
    </Shell>
  );
}
