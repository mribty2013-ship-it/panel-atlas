import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { assertSameOrigin } from "@/lib/csrf";
import { allowRate } from "@/lib/device-auth";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { resellerBySignupToken } from "@/lib/ownership";
import { classicLinesEnabled } from "@/lib/classic-lines";
import { normalizeMac } from "@/lib/mac";
import { lookupPendingDevice } from "@/lib/player";
import {
  STORE_ACCESS_COOKIE,
  createStoreRenewalRequest,
  sessionAccess,
  storeTestOpen,
} from "@/lib/store-access";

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
  const closed = `/b/${encodeURIComponent(token)}`;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRate(`boutique:${ip}:${token}`, 8, 15 * 60_000)) return redirectTo(`${closed}?error=1`);
  const reseller = await resellerBySignupToken(token);
  if (!reseller?.tenant_id) return redirectTo(closed);

  const session = (await cookies()).get(STORE_ACCESS_COOKIE)?.value ?? "";
  const sessionRow = session ? await sessionAccess(reseller.id, session) : null;
  const access = sessionRow && sessionRow.tenant_id === reseller.tenant_id ? sessionRow : null;
  const testOpen = await storeTestOpen(reseller.tenant_id);
  if (!access && !testOpen) return redirectTo(closed);

  let subscriptionId = "";
  if (textField(form, "mode") === "classic" && (await classicLinesEnabled(reseller.tenant_id))) {
    const username = textField(form, "username");
    const password = textField(form, "password");
    const sub = (
      await sql<{ id: string; line_password: string }>(
        "select id, line_password from subscriptions where line_username = $1 and reseller_id = $2 and tenant_id = $3",
        [username, reseller.id, reseller.tenant_id],
      )
    )[0];
    if (!sub || !sameSecret(password, sub.line_password)) return redirectTo(`${closed}?error=1`);
    subscriptionId = sub.id;
  } else {
    const mac = normalizeMac(textField(form, "mac"));
    const key = textField(form, "key");
    if (!mac || !key) return redirectTo(`${closed}?error=1`);
    const device = await lookupPendingDevice(reseller.tenant_id, mac, key);
    if (!device || device.status !== "active") return redirectTo(`${closed}?error=1`);
    const sub = (
      await sql<{ id: string }>(
        "select id from subscriptions where device_mac = $1 and reseller_id = $2 and tenant_id = $3",
        [mac, reseller.id, reseller.tenant_id],
      )
    )[0];
    if (!sub) return redirectTo(`${closed}?error=1`);
    subscriptionId = sub.id;
  }

  const planId = textField(form, "planId");
  const created = await createStoreRenewalRequest({
    tenantId: reseller.tenant_id,
    resellerId: reseller.id,
    subscriptionId,
    planId,
    accessId: access?.id ?? null,
  });
  if (!created) return redirectTo(`${closed}?error=1`);
  return redirectTo(`${closed}?ok=1`);
}
