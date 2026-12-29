import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { notifyReport } from "@/lib/health";
import { flushReminders } from "@/lib/reminders";
import { redirectTo, textField } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "customer") return redirectTo("/connexion");
  const form = await request.formData();
  const sub = (
    await sql<{
      id: string;
      reseller_id: string;
      tenant_id: string | null;
      line_username: string;
      customer_name: string;
      status: string;
      expires_at: string;
    }>(
      `select id, reseller_id, tenant_id, line_username, customer_name, status, expires_at::text
       from subscriptions where customer_user_id = $1 order by created_at desc limit 1`,
      [user.id],
    )
  )[0];
  if (!sub) return redirectTo("/client");
  const channel = textField(form, "channel").slice(0, 80);
  const message = (textField(form, "message") || "Problème de lecture").slice(0, 280);
  await sql(
    `insert into customer_reports (subscription_id, reseller_id, channel_name, message) values ($1, $2, $3, $4)`,
    [sub.id, sub.reseller_id, channel || null, message],
  );
  await notifyReport({
    resellerId: sub.reseller_id,
    customer: sub.customer_name,
    username: sub.line_username,
    status: sub.status,
    expiresAt: sub.expires_at,
    channel: channel || null,
    message,
  });
  await flushReminders(sub.tenant_id).catch(() => undefined);
  return redirectTo("/client?signale=1");
}
