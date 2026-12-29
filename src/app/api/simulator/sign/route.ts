import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { readTenantSetting } from "@/lib/tenant-settings";
import { ensureAppKey, signDeviceRequest } from "@/lib/device-auth";
import { sql } from "@/lib/db";

const ALLOWED_PATHS = new Set([
  "/api/v1/device/register",
  "/api/v1/device/status",
  "/api/v1/device/access",
]);

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.isPlatform || !user.tenantId || (user.role !== "admin" && user.role !== "reseller")) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }
  const tenant = (
    await sql<{ id: string; player_code: string }>(
      "select id, player_code from tenants where player_code = 'ATLAS'",
    )
  )[0];
  if (!tenant || tenant.id !== user.tenantId) return Response.json({ error: "Démo indisponible." }, { status: 404 });
  const adapter = (await readTenantSetting(tenant.id, "adapter")) || "mock";
  if (adapter !== "mock") return Response.json({ error: "Simulateur réservé aux données d'exemple." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { timestamp?: string; method?: string; path?: string; body?: string } | null;
  if (!body) return Response.json({ error: "Requête invalide." }, { status: 400 });
  const timestamp = String(body.timestamp ?? "");
  const method = String(body.method ?? "POST").toUpperCase();
  const path = String(body.path ?? "");
  const rawBody = String(body.body ?? "");
  if (method !== "POST" || !ALLOWED_PATHS.has(path) || rawBody.length > 4000) {
    return Response.json({ error: "Chemin refusé." }, { status: 400 });
  }
  const secret = await ensureAppKey(tenant.id);
  return Response.json({
    tenantCode: tenant.player_code,
    signature: signDeviceRequest(secret, timestamp, method, path, rawBody),
  });
}
