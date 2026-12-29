import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { lookupPendingDevice } from "@/lib/player";
import { normalizeMac } from "@/lib/mac";

const COOKIE = "device_lookup";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "reseller" || !user.tenantId) return redirectTo("/");
  const form = await request.formData();
  const mac = normalizeMac(textField(form, "mac"));
  const key = textField(form, "key");
  if (!mac || !key) return redirectTo("/reseller/appareils?error=" + encodeURIComponent("MAC ou clé invalide."));
  const device = await lookupPendingDevice(user.tenantId, mac, key);
  if (!device) return redirectTo("/reseller/appareils?error=" + encodeURIComponent("Aucun appareil avec ce MAC et cette clé."));
  const jar = await cookies();
  jar.set(COOKIE, Buffer.from(JSON.stringify({ mac: device.mac, key })).toString("base64url"), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure: process.env.NODE_ENV === "production",
  });
  return redirectTo(`/reseller/appareils?mac=${encodeURIComponent(device.mac)}`);
}
