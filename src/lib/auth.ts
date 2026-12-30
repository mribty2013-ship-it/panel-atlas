import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "./db";
import { verifyPassword } from "./password";

export type Role = "admin" | "reseller" | "customer";

export type SessionUser = {
  id: string;
  login: string;
  role: Role;
  name: string;
  status: string;
  resellerId: string | null;
  resellerStatus: string | null;
  resellerCode: string | null;
  parentResellerId: string | null;
  tenantId: string | null;
  isPlatform: boolean;
};

const COOKIE = "panel_session";
const SESSION_DAYS = 14;

export async function login(loginName: string, password: string, ip = ""): Promise<SessionUser | "totp" | null> {
  const recent = await sql<{ same_ip: string; total: string; ip_total: string }>(
    `select
       count(*) filter (where login = $1 and ip = $2)::text as same_ip,
       count(*) filter (where login = $1)::text as total,
       count(*) filter (where ip = $2)::text as ip_total
     from login_attempts
     where attempted_at > now() - interval '15 minutes'
       and (login = $1 or ip = $2)`,
    [loginName, ip],
  );
  if (Number(recent[0]?.same_ip ?? 0) >= 8 || Number(recent[0]?.total ?? 0) >= 30 || Number(recent[0]?.ip_total ?? 0) >= 20) {
    return null;
  }

  const rows = await sql<{
    id: string;
    login: string;
    password_hash: string;
    role: Role;
    name: string;
    status: string;
    totp_enabled: boolean;
    is_platform: boolean;
    must_setup: boolean;
  }>("select id, login, password_hash, role, name, status, totp_enabled, is_platform, must_setup from users where login = $1", [loginName]);
  const user = rows[0];
  if (!user || user.status !== "active" || user.must_setup || !verifyPassword(password, user.password_hash)) {
    await sql("insert into login_attempts (login, ip) values ($1, $2)", [loginName, ip]);
    return null;
  }

  await sql("delete from login_attempts where login = $1 and ip = $2", [loginName, ip]);

  if (!user.is_platform) {
    const tenant = await sql<{ status: string; trial_ends_at: string | null; paid_until: string | null }>(
      `select t.status, t.trial_ends_at::text, t.paid_until::text
       from users u join tenants t on t.id = u.tenant_id where u.id = $1`,
      [user.id],
    );
    const row = tenant[0];
    if (row?.status === "suspended") return null;
    if (row?.status === "trial" && row.trial_ends_at && new Date(row.trial_ends_at) < new Date()) return null;
  }

  if (user.totp_enabled) {
    const challenge = randomBytes(32).toString("hex");
    await sql("insert into login_challenges (id, user_id, expires_at) values ($1, $2, now() + interval '10 minutes')", [
      challenge,
      user.id,
    ]);
    const jar = await cookies();
    jar.set("panel_2fa", challenge, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
    return "totp";
  }

  return startSession(user.id);
}

export async function startSession(userId: string): Promise<SessionUser | null> {
  const sessionId = randomBytes(32).toString("hex");
  await sql("insert into sessions (id, user_id, expires_at) values ($1, $2, now() + interval '14 days')", [
    sessionId,
    userId,
  ]);
  const jar = await cookies();
  jar.set(COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return getSessionUser();
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  const sessionId = jar.get(COOKIE)?.value;
  if (sessionId) await sql("delete from sessions where id = $1", [sessionId]);
  jar.delete(COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const sessionId = jar.get(COOKIE)?.value;
  if (!sessionId) return null;
  const rows = await sql<SessionUser>(
    `select u.id, u.login, u.role, u.name, u.status,
            r.id as "resellerId", r.status as "resellerStatus", r.code as "resellerCode",
            r.parent_reseller_id as "parentResellerId",
            u.tenant_id as "tenantId",
            u.is_platform as "isPlatform"
     from sessions s
     join users u on u.id = s.user_id
     left join resellers r on r.user_id = u.id
     where s.id = $1 and s.expires_at > now()`,
    [sessionId],
  );
  const user = rows[0];
  if (!user || user.status !== "active") return null;
  if (user.role === "reseller" && user.resellerStatus !== "active") return null;
  return user;
}

export async function requireRole(role: Role): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.role !== role) {
    throw new Error("unauthorized");
  }
  return user;
}

export function homeFor(role: Role, platform = false): string {
  if (platform) return "/plateforme";
  if (role === "admin") return "/admin";
  if (role === "reseller") return "/reseller";
  return "/client";
}
