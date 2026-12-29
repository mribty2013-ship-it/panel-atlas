import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { IaPlayerSimulator } from "@/components/ia-player-simulator";

export default async function SimulatorPage() {
  const user = await getSessionUser();
  if (!user || user.isPlatform || !user.tenantId || (user.role !== "admin" && user.role !== "reseller")) {
    redirect("/connexion");
  }
  return <IaPlayerSimulator />;
}
