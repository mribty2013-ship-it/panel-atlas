import { bearerToken, verifySignedRequest } from "@/lib/device-auth";
import { deviceJson, readRawBody } from "@/lib/device-http";
import { deviceStatus } from "@/lib/player";

export async function POST(request: Request) {
  const raw = await readRawBody(request);
  const auth = await verifySignedRequest(request, raw);
  if (!auth.ok) return deviceJson({ error: auth.error }, auth.status);
  const status = await deviceStatus(auth.tenantId, bearerToken(request));
  if (!status) return deviceJson({ error: "Jeton appareil invalide." }, 401);
  return deviceJson({ contact: status.contact, state: status.state, message: status.message });
}
