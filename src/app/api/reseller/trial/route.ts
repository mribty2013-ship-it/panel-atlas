import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { cookies } from "next/headers";
import { redirectTo, textField } from "@/lib/http";
import { createTrial } from "@/lib/sales";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId) return redirectTo("/");
  const form = await request.formData();
  try {
    const trial = await createTrial({
      resellerId: user.resellerId,
      customerName: textField(form, "name"),
      customerPhone: textField(form, "phone"),
      actorUserId: user.id,
    });
    const jar = await cookies();
    jar.set("trial_receipt", JSON.stringify({ login: trial.lineUsername, pass: trial.linePassword }), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 300,
    });
    return redirectTo("/reseller/essais?created=1");
  } catch (error) {
    const message = error instanceof Error ? error.message : "erreur";
    return redirectTo(`/reseller/essais?error=${encodeURIComponent(message)}`);
  }
}
