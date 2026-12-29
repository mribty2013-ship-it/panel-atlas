import { assertSameOrigin } from "@/lib/csrf";
import { readTenantSetting } from "@/lib/tenant-settings";
import { ensureAppKey, signDeviceRequest } from "@/lib/device-auth";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const tenant = (
    await sql<{ id: string; player_code: string }>(
      "select id, player_code from tenants where player_code = 'ATLAS'",
    )
  )[0];
  if (!tenant) return Response.json({ error: "Démo indisponible." }, { status: 404 });
  const adapter = (await readTenantSetting(tenant.id, "adapter")) || "mock";
  if (adapter !== "mock") return Response.json({ error: "Simulateur réservé aux données d'exemple." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { timestamp?: string; method?: string; path?: string; body?: string } | null;
  if (!body) return Response.json({ error: "Requête invalide." }, { status: 400 });
  const timestamp = String(body.timestamp ?? "");
  const method = String(body.method ?? "POST");
  const path = String(body.path ?? "");
  if (!path.startsWith("/api/v1/device/")) return Response.json({ error: "Chemin refusé." }, { status: 400 });
  const secret = await ensureAppKey(tenant.id);
  return Response.json({
    tenantCode: tenant.player_code,
    signature: signDeviceRequest(secret, timestamp, method, path, String(body.body ?? "")),
  });
}
