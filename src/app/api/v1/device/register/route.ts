import { verifySignedRequest } from "@/lib/device-auth";
import { deviceJson, parseDeviceJson, readRawBody } from "@/lib/device-http";
import { registerPlayerDevice } from "@/lib/player";

export async function POST(request: Request) {
  const raw = await readRawBody(request);
  const auth = await verifySignedRequest(request, raw);
  if (!auth.ok) return deviceJson({ error: auth.error }, auth.status);
  const body = parseDeviceJson(raw);
  if (!body) return deviceJson({ error: "Corps JSON invalide." }, 400);
  if (String(body.tenantCode ?? "").trim().toUpperCase() !== auth.tenantCode) {
    return deviceJson({ error: "Le code serveur ne correspond pas." }, 400);
  }
  const result = await registerPlayerDevice({
    tenantId: auth.tenantId,
    mac: String(body.mac ?? ""),
    deviceKey: String(body.deviceKey ?? ""),
    platform: String(body.platform ?? "android"),
    appVersion: String(body.appVersion ?? ""),
  });
  if (!result.ok) return deviceJson({ error: result.error }, 400);
  return deviceJson({ token: result.token, state: result.state });
}
