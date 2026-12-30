import { randomBytes, scryptSync } from "node:crypto";

const LOCK_NAME = "demo_credentials_v1";

const DEMO_LOGINS = [
  "admin",
  "casa",
  "rabat",
  "fes",
  "souscasa",
  "client",
  "clientcasa",
  "nord",
  "mininord",
  "minisud",
  "miniest",
  "atlas",
  "rifadmin",
  "rifgros",
];

function discardedPasswordHash() {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(randomBytes(24).toString("base64url"), salt, 32).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function productionLockEnabled() {
  return process.env.NODE_ENV === "production" && Boolean(process.env.DATABASE_URL?.trim());
}

export async function lockProductionDemo(query) {
  if (!productionLockEnabled()) return false;
  const done = await query("select name from production_locks where name = $1", [LOCK_NAME]);
  if (done[0]) return false;

  await query(
    `update users
     set password_hash = $1,
         status = case when is_platform or login = 'admin' then 'active' else 'suspended' end,
         must_setup = is_platform
     where login = any($2::text[])`,
    [discardedPasswordHash(), DEMO_LOGINS],
  );
  await query(
    `delete from sessions
     where user_id in (select id from users where login = any($1::text[]))`,
    [DEMO_LOGINS],
  );
  await query(
    `update subscriptions
     set line_password = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
         device_key = replace(gen_random_uuid()::text, '-', '')`,
  );
  await query(
    `update player_devices
     set device_key_hash = '!',
         device_token_hash = null`,
  );

  await query("insert into production_locks (name) values ($1) on conflict (name) do nothing", [LOCK_NAME]);
  return true;
}
