import { logout } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  await logout();
  return redirectTo("/");
}
