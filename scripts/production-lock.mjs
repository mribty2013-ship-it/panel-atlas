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

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function randomSecret() {
  return randomBytes(24).toString("base64url");
}

export function productionLockEnabled() {
  return process.env.NODE_ENV === "production" && Boolean(process.env.DATABASE_URL?.trim());
}

export async function lockProductionDemo(query) {
  if (!productionLockEnabled()) return false;
  const done = await query("select name from production_locks where name = $1", [LOCK_NAME]);
  if (done[0]) return false;

  for (const login of DEMO_LOGINS) {
    const rows = await query("select id, is_platform from users where login = $1", [login]);
    const user = rows[0];
    if (!user) continue;
    const owner = user.is_platform === true || user.is_platform === "t";
    await query(
      `update users
       set password_hash = $2,
           status = $3,
           must_setup = $4
       where id = $1`,
      [user.id, hashPassword(randomSecret()), owner ? "active" : login === "admin" ? "active" : "suspended", owner],
    );
    await query("delete from sessions where user_id = $1", [user.id]);
  }

  const lines = await query("select id from subscriptions");
  for (const line of lines) {
    await query("update subscriptions set line_password = $2, device_key = $3 where id = $1", [
      line.id,
      randomSecret(),
      randomSecret(),
    ]);
  }

  const devices = await query("select id from player_devices");
  for (const device of devices) {
    await query(
      "update player_devices set device_key_hash = $2, device_token_hash = null where id = $1",
      [device.id, hashPassword(randomSecret())],
    );
  }

  await query("insert into production_locks (name) values ($1)", [LOCK_NAME]);
  return true;
}
