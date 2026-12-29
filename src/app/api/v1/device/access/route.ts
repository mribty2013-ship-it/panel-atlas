import { bearerToken, verifySignedRequest } from "@/lib/device-auth";
import { deviceJson, readRawBody } from "@/lib/device-http";
import { deviceAccess, deviceByToken } from "@/lib/player";

export async function POST(request: Request) {
  const raw = await readRawBody(request);
  const auth = await verifySignedRequest(request, raw);
  if (!auth.ok) return deviceJson({ error: auth.error }, auth.status);
  const token = bearerToken(request);
  if (!(await deviceByToken(auth.tenantId, token))) return deviceJson({ error: "Jeton appareil invalide." }, 401);
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  const access = await deviceAccess(auth.tenantId, token, `${proto}://${host}`);
  if (!access) return deviceJson({ error: "Accès indisponible tant que l'appareil n'est pas actif." }, 403);
  return deviceJson(access);
}
