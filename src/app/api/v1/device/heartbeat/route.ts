import { bearerToken, verifySignedRequest } from "@/lib/device-auth";
import { deviceJson, parseDeviceJson, readRawBody } from "@/lib/device-http";
import { deviceByToken } from "@/lib/player";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const raw = await readRawBody(request);
  const auth = await verifySignedRequest(request, raw);
  if (!auth.ok) return deviceJson({ error: auth.error }, auth.status);
  const device = await deviceByToken(auth.tenantId, bearerToken(request));
  if (!device) return deviceJson({ error: "Jeton appareil invalide." }, 401);
  const body = parseDeviceJson(raw);
  if (!body) return deviceJson({ error: "Corps JSON invalide." }, 400);
  if (body.appVersion) {
    await sql("update player_devices set app_version = $2, last_seen_at = now() where id = $1", [
      device.id,
      String(body.appVersion).slice(0, 32),
    ]);
  }
  return deviceJson({ ok: true, lastSeenAt: new Date().toISOString() });
}
