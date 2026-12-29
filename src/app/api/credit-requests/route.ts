import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId) return redirectTo("/");
  const form = await request.formData();
  const amount = Number(textField(form, "amount"));
  if (!Number.isFinite(amount) || amount <= 0) return redirectTo("/reseller/credits");
  const file = form.get("receipt");
  let mime: string | null = null;
  let bytes: Buffer | null = null;
  if (file instanceof File && file.size > 0) {
    if (!ALLOWED.has(file.type) || file.size > 1_500_000) return redirectTo("/reseller/credits");
    mime = file.type;
    bytes = Buffer.from(await file.arrayBuffer());
  }
  await sql(
    `insert into credit_requests (reseller_id, amount, method, note, receipt_mime, receipt_bytes)
     values ($1, $2, $3, $4, $5, $6)`,
    [user.resellerId, amount, textField(form, "method"), textField(form, "note"), mime, bytes],
  );
  await audit(user.id, "credit_request", `Demande de ${amount} crédits`, "reseller", user.resellerId);
  return redirectTo("/reseller/credits");
}
