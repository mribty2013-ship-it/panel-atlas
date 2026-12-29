import { getSessionUser } from "@/lib/auth";
import { liveSnapshot } from "@/lib/live";

export async function GET() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "reseller") || user.isPlatform || !user.tenantId) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const data = await liveSnapshot({
    role: user.role,
    tenantId: user.tenantId,
    resellerId: user.resellerId,
    adminBase: user.role === "admin",
  });
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}
