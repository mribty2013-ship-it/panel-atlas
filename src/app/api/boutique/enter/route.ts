import { cookies } from "next/headers";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { resellerBySignupToken } from "@/lib/ownership";
import {
  STORE_ACCESS_COOKIE,
  codeAttemptsBlocked,
  findLiveAccessBySecret,
  openStoreSession,
  recordCodeAttempt,
  storeTestOpen,
} from "@/lib/store-access";

async function grant(token: string, secret: string, ip: string): Promise<Response> {
  const closed = `/b/${encodeURIComponent(token)}`;
  if (await codeAttemptsBlocked(ip)) return redirectTo(closed);
  const reseller = await resellerBySignupToken(token);
  if (!reseller?.tenant_id) {
    await recordCodeAttempt(ip);
    return redirectTo(closed);
  }
  if (await storeTestOpen(reseller.tenant_id)) return redirectTo(closed);
  const access = await findLiveAccessBySecret(reseller.id, secret);
  if (!access || access.tenant_id !== reseller.tenant_id) {
    await recordCodeAttempt(ip);
    return redirectTo(closed);
  }
  const session = await openStoreSession(access);
  const jar = await cookies();
  jar.set(STORE_ACCESS_COOKIE, session, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(access.expires_at),
  });
  return redirectTo(closed);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const secret = url.searchParams.get("acces") ?? "";
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return grant(token, secret, ip);
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const form = await request.formData();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return grant(textField(form, "token"), textField(form, "code"), ip);
}
