import { timingSafeEqual } from "node:crypto";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { hashPassword } from "@/lib/password";

function sameToken(given: string, expected: string): boolean {
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  if (!expected || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const recent = await sql<{ n: string }>(
    "select count(*)::text as n from admin_setup_attempts where ip = $1 and attempted_at > now() - interval '15 minutes'",
    [ip],
  );
  if (Number(recent[0]?.n ?? 0) >= 8) return redirectTo("/setup?error=1");

  const form = await request.formData();
  const token = textField(form, "token");
  const password = textField(form, "password");
  const expected = process.env.PANEL_ADMIN_SETUP_TOKEN?.trim() ?? "";
  const owner = (
    await sql<{ id: string; must_setup: boolean }>(
      "select id, must_setup from users where login = 'atlas' and is_platform = true",
    )
  )[0];
  if (!owner?.must_setup || password.length < 10 || !sameToken(token, expected)) {
    await sql("insert into admin_setup_attempts (ip) values ($1)", [ip]);
    return redirectTo("/setup?error=1");
  }
  await sql(
    "update users set password_hash = $2, must_setup = false, status = 'active' where id = $1 and must_setup = true",
    [owner.id, hashPassword(password)],
  );
  await sql("delete from sessions where user_id = $1", [owner.id]);
  return redirectTo("/setup?ok=1");
}
