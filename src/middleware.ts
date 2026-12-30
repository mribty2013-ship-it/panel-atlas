import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function isPublic(path: string): boolean {
  if (path === "/connexion" || path === "/login" || path === "/login/2fa" || path === "/setup") return true;
  if (path === "/api/login" || path === "/api/login/2fa" || path === "/api/logout" || path === "/api/setup") return true;
  if (path === "/api/locale" || path === "/api/theme") return true;
  if (path === "/api/signup" || path.startsWith("/i/") || path.startsWith("/b/") || path.startsWith("/api/boutique/")) return true;
  if (path.startsWith("/api/v1/device/")) return true;
  if (path === "/api/payments/webhook") return true;
  return false;
}

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const response = isPublic(path) || request.cookies.get("panel_session")?.value
    ? NextResponse.next()
    : path.startsWith("/api/")
      ? NextResponse.json({ error: "unauthorized" }, { status: 401 })
      : NextResponse.redirect(new URL("/connexion", request.url));
  if (!request.cookies.get("panel_device")?.value) {
    response.cookies.set("panel_device", crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
    });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|mp4|ico)$).*)"],
};
