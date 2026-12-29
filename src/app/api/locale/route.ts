import { cookies } from "next/headers";
import { assertSameOrigin } from "@/lib/csrf";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const jar = await cookies();
  const next = jar.get("locale")?.value === "ar" ? "fr" : "ar";
  jar.set("locale", next, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  const referer = request.headers.get("referer");
  let path = "/";
  if (referer) {
    try {
      const url = new URL(referer);
      const nextPath = url.pathname + url.search;
      if (nextPath.startsWith("/") && !nextPath.startsWith("//") && !nextPath.includes("\\")) path = nextPath;
    } catch {
      path = "/";
    }
  }
  return new Response(null, { status: 303, headers: { Location: path } });
}
