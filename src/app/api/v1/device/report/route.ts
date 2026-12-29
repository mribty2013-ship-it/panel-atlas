import { sql } from "@/lib/db";
import { bearerToken, verifySignedRequest } from "@/lib/device-auth";
import { deviceJson, parseDeviceJson, readRawBody } from "@/lib/device-http";
import { notifyReport } from "@/lib/health";
import { deviceLine } from "@/lib/player";
import { flushReminders } from "@/lib/reminders";

export async function POST(request: Request) {
  const raw = await readRawBody(request);
  const auth = await verifySignedRequest(request, raw);
  if (!auth.ok) return deviceJson({ error: auth.error }, auth.status);
  const line = await deviceLine(auth.tenantId, bearerToken(request));
  if (!line) return deviceJson({ error: "Signalement réservé à un appareil actif." }, 403);
  const body = parseDeviceJson(raw);
  if (!body) return deviceJson({ error: "Corps JSON invalide." }, 400);
  const channel = String(body.channel ?? "").slice(0, 80);
  const message = (String(body.message ?? "").trim() || "Problème signalé depuis IA Player").slice(0, 280);
  await sql(
    `insert into customer_reports (subscription_id, reseller_id, channel_name, message) values ($1, $2, $3, $4)`,
    [line.id, line.reseller_id, channel || null, message],
  );
  await notifyReport({
    resellerId: line.reseller_id,
    customer: line.customer_name,
    username: line.line_username,
    status: line.status,
    expiresAt: line.expires_at,
    channel: channel || null,
    message,
  });
  await flushReminders(line.tenant_id).catch(() => undefined);
  return deviceJson({ ok: true });
}
