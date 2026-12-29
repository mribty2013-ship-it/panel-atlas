import { timingSafeEqual } from "node:crypto";
import { assertSameOrigin } from "@/lib/csrf";
import { allowRate } from "@/lib/device-auth";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { resellerBySignupToken } from "@/lib/ownership";
import { renewSale } from "@/lib/sales";
import { classicLinesEnabled } from "@/lib/classic-lines";
import { normalizeMac } from "@/lib/mac";
import { lookupPendingDevice } from "@/lib/player";

function sameSecret(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const form = await request.formData();
  const token = textField(form, "token");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRate(`boutique:${ip}:${token}`, 8, 15 * 60_000)) {
    return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
  }
  const reseller = await resellerBySignupToken(token);
  if (!reseller) return redirectTo(`/b/${encodeURIComponent(token)}`);

  if (textField(form, "mode") === "classic" && (await classicLinesEnabled(reseller.tenant_id))) {
    const username = textField(form, "username");
    const password = textField(form, "password");
    const sub = (
      await sql<{ id: string; reseller_id: string; line_password: string }>(
        "select id, reseller_id, line_password from subscriptions where line_username = $1 and reseller_id = $2",
        [username, reseller.id],
      )
    )[0];
    if (!sub || !sameSecret(password, sub.line_password)) return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
    try {
      await renewSale({ subscriptionId: sub.id, planId: textField(form, "planId"), resellerId: reseller.id });
    } catch {
      return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
    }
    return redirectTo(`/b/${encodeURIComponent(token)}?ok=1`);
  }

  const mac = normalizeMac(textField(form, "mac"));
  const key = textField(form, "key");
  if (!mac || !key || !reseller.tenant_id) return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
  const device = await lookupPendingDevice(reseller.tenant_id, mac, key);
  if (!device || device.status !== "active") return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
  const sub = (
    await sql<{ id: string }>(
      "select id from subscriptions where device_mac = $1 and reseller_id = $2",
      [mac, reseller.id],
    )
  )[0];
  if (!sub) return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
  try {
    await renewSale({ subscriptionId: sub.id, planId: textField(form, "planId"), resellerId: reseller.id });
  } catch {
    return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
  }
  return redirectTo(`/b/${encodeURIComponent(token)}?ok=1`);
}
