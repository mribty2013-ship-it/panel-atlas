import { cookies } from "next/headers";
import { assertSameOrigin } from "@/lib/csrf";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const jar = await cookies();
  const next = jar.get("theme")?.value === "light" ? "dark" : "light";
  jar.set("theme", next, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  const referer = request.headers.get("referer");
  let path = "/";
  if (referer) {
    try {
      const url = new URL(referer);
      if (url.pathname.startsWith("/") && !url.pathname.startsWith("//")) path = url.pathname;
    } catch {
      path = "/";
    }
  }
  return new Response(null, { status: 303, headers: { Location: path } });
}
