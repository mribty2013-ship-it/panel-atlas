import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "reseller")) return redirectTo("/connexion");
  const form = await request.formData();
  const chat = textField(form, "telegram").slice(0, 64);
  await sql("update users set telegram_chat_id = $1 where id = $2", [chat || null, user.id]);
  return redirectTo(user.role === "admin" ? "/admin/chaines" : "/reseller/sante");
}
