import { randomBytes, scryptSync } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

const LOCKED = "!";

const LOGINS = [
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

function envPassword(login) {
  const key = `DEMO_PASSWORD_${login.toUpperCase()}`;
  const value = process.env[key]?.trim() ?? "";
  return value;
}

function generatedPassword() {
  return randomBytes(12).toString("base64url");
}

export async function seedDemoLogins(query, options = {}) {
  const printGenerated = options.printGenerated === true;
  const updated = [];
  for (const login of LOGINS) {
    const rows = await query("select id, password_hash from users where login = $1", [login]);
    const user = rows[0];
    if (!user) continue;
    const fromEnv = envPassword(login);
    if (fromEnv) {
      if (fromEnv.length < 8) throw new Error(`${`DEMO_PASSWORD_${login.toUpperCase()}`} doit contenir au moins 8 caractères.`);
      await query("update users set password_hash = $1 where id = $2", [hashPassword(fromEnv), user.id]);
      updated.push({ login, source: "env" });
      continue;
    }
    if (user.password_hash !== LOCKED) continue;
    const password = generatedPassword();
    await query("update users set password_hash = $1 where id = $2", [hashPassword(password), user.id]);
    updated.push({ login, source: "generated", password: printGenerated ? password : undefined });
  }

  const linePassword = process.env.DEMO_LINE_PASSWORD?.trim() || "";
  if (linePassword) {
    await query("update subscriptions set line_password = $1 where line_username in ('demo.client', 'casa.client')", [linePassword]);
  } else {
    const missing = await query(
      "select id from subscriptions where line_username in ('demo.client', 'casa.client') and line_password in ('', 'sample')",
    );
    if (missing.length > 0) {
      const password = generatedPassword();
      await query("update subscriptions set line_password = $1 where line_username in ('demo.client', 'casa.client')", [password]);
      if (printGenerated) updated.push({ login: "line:demo.client,casa.client", source: "generated", password });
    }
  }

  const deviceKey = process.env.DEMO_DEVICE_KEY?.trim() || "";
  if (deviceKey) {
    await query("update subscriptions set device_key = $1 where line_username = 'casa.client'", [deviceKey]);
  } else {
    const row = (await query("select device_key from subscriptions where line_username = 'casa.client'"))[0];
    if (row && !row.device_key) {
      const key = String(100000 + (randomBytes(2).readUInt16BE(0) % 900000));
      await query("update subscriptions set device_key = $1 where line_username = 'casa.client'", [key]);
      if (printGenerated) updated.push({ login: "device:casa.client", source: "generated", password: key });
    }
  }

  return updated;
}

async function openQuery() {
  const url = process.env.DATABASE_URL?.trim() ?? "";
  if (url) {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url });
    await client.connect();
    return {
      query: async (text, params = []) => (await client.query(text, params)).rows,
      close: () => client.end(),
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(".pglite");
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set((await db.query("select name from schema_migrations")).rows.map((row) => row.name));
  const files = (await readdir("migrations")).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files.filter((name) => !done.has(name))) {
    await db.transaction(async (tx) => {
      await tx.exec(await readFile(path.join("migrations", file), "utf8"));
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
  return {
    query: async (text, params = []) => (await db.query(text, params)).rows,
    close: () => db.close(),
  };
}

const invoked = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (invoked) {
  const connection = await openQuery();
  try {
    const updated = await seedDemoLogins(connection.query, { printGenerated: true });
    if (updated.length === 0) {
      console.log("Aucun compte de démonstration à initialiser.");
    }
    for (const row of updated) {
      if (row.source === "env") console.log(`${row.login}: mot de passe lu depuis l'environnement.`);
      else console.log(`${row.login}: ${row.password}`);
    }
  } finally {
    await connection.close();
  }
}
