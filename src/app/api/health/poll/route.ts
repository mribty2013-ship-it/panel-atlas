import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { refreshHealth } from "@/lib/health";
import { redirectTo } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "reseller")) return redirectTo("/connexion");
  if (user.role === "admin" && (user.isPlatform || !user.tenantId)) return redirectTo("/connexion");
  if (!user.tenantId) return redirectTo("/connexion");
  await refreshHealth(user.tenantId);
  const next = user.role === "admin" ? "/admin/chaines" : "/reseller/sante";
  return redirectTo(next);
}
