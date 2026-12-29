import { login, homeFor } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const form = await request.formData();
  const user = await login(textField(form, "login"), textField(form, "password"));
  if (!user) return redirectTo("/connexion?error=1");
  if (user === "totp") return redirectTo("/login/2fa");
  return redirectTo(homeFor(user.role, user.isPlatform));
}
