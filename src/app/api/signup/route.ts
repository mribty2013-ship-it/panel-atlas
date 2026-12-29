import { cookies } from "next/headers";
import { assertSameOrigin } from "@/lib/csrf";
import { allowRate } from "@/lib/device-auth";
import { redirectTo, textField } from "@/lib/http";
import { createSale } from "@/lib/sales";
import { resellerBySignupToken } from "@/lib/ownership";
import { classicLinesEnabled } from "@/lib/classic-lines";
import { normalizeMac } from "@/lib/mac";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const form = await request.formData();
  const code = textField(form, "code");
  const reseller = await resellerBySignupToken(code);
  if (!reseller) return redirectTo(`/i/${encodeURIComponent(code)}?error=lien`);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRate(`signup:${ip}:${code}`, 8, 15 * 60_000)) {
    return redirectTo(`/i/${encodeURIComponent(code)}?error=${encodeURIComponent("Trop de demandes.")}`);
  }

  if (textField(form, "mode") === "classic" && (await classicLinesEnabled(reseller.tenant_id))) {
    const login = textField(form, "login").toLowerCase();
    const password = textField(form, "password");
    if (!/^[a-z0-9._-]{3,32}$/.test(login) || password.length < 8) {
      return redirectTo(`/i/${encodeURIComponent(code)}?error=identifiant`);
    }
    const jar = await cookies();
    try {
      const sale = await createSale({
        resellerId: reseller.id,
        planId: textField(form, "planId"),
        customerName: textField(form, "name"),
        customerPhone: textField(form, "phone"),
        customerEmail: textField(form, "email"),
        deviceFingerprint: jar.get("panel_device")?.value,
        login,
        password,
        createdVia: "link",
      });
      jar.set("signup_receipt", JSON.stringify({ login: sale.login, user: sale.lineUsername, pass: sale.linePassword }), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 300,
      });
      return redirectTo(`/i/${encodeURIComponent(code)}?ok=1`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "erreur";
      const codeName = message.includes("Crédits") ? "credits" : encodeURIComponent(message);
      return redirectTo(`/i/${encodeURIComponent(code)}?error=${codeName}`);
    }
  }

  const mac = normalizeMac(textField(form, "mac"));
  if (!mac || !reseller.tenant_id) return redirectTo(`/i/${encodeURIComponent(code)}?error=${encodeURIComponent("MAC invalide.")}`);
  const taken = await sql<{ reseller_id: string }>(
    "select reseller_id from subscriptions where device_mac = $1 and status = 'active' and tenant_id = $2",
    [mac, reseller.tenant_id],
  );
  if (taken[0] && taken[0].reseller_id !== reseller.id) {
    return redirectTo(`/i/${encodeURIComponent(code)}?error=${encodeURIComponent("Ce MAC appartient déjà à un autre vendeur.")}`);
  }
  if (taken[0]) {
    return redirectTo(`/i/${encodeURIComponent(code)}?error=${encodeURIComponent("Cet appareil est déjà actif chez votre revendeur.")}`);
  }
  const claim = (
    await sql<{ reseller_id: string; status: string }>(
      "select reseller_id, status from player_mac_claims where tenant_id = $1 and mac = $2",
      [reseller.tenant_id, mac],
    )
  )[0];
  if (claim && claim.reseller_id !== reseller.id) {
    return redirectTo(`/i/${encodeURIComponent(code)}?error=${encodeURIComponent("Ce MAC est déjà rattaché à un autre vendeur.")}`);
  }
  await sql(
    `insert into player_mac_claims (tenant_id, reseller_id, mac, customer_name, customer_phone, status)
     values ($1, $2, $3, $4, $5, 'open')
     on conflict (tenant_id, mac) do update
       set customer_name = excluded.customer_name,
           customer_phone = excluded.customer_phone,
           status = 'open'
     where player_mac_claims.reseller_id = excluded.reseller_id`,
    [reseller.tenant_id, reseller.id, mac, textField(form, "name") || null, textField(form, "phone") || null],
  );
  return redirectTo(`/i/${encodeURIComponent(code)}?ok=mac`);
}
