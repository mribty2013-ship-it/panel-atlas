import { cookies } from "next/headers";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { createSale } from "@/lib/sales";
import { resellerBySignupToken } from "@/lib/ownership";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const form = await request.formData();
  const code = textField(form, "code");
  const reseller = await resellerBySignupToken(code);
  if (!reseller) return redirectTo(`/i/${encodeURIComponent(code)}?error=lien`);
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
