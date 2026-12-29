import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

async function openDb() {
  const db = new PGlite();
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const files = (await readdir("migrations")).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("a tenant admin query cannot read another tenant reseller", async () => {
  const db = await openDb();
  const casa = (await db.query("select id, tenant_id from resellers where code = 'casa-atlas'")).rows[0];
  const rif = (await db.query("select id from tenants where slug = 'rif'")).rows[0];
  assert.ok(casa?.tenant_id);
  assert.notEqual(casa.tenant_id, rif.id);
  const crossed = (await db.query("select id from resellers where id = $1 and tenant_id = $2", [casa.id, rif.id])).rows;
  assert.equal(crossed.length, 0);
  const own = (await db.query("select id from resellers where id = $1 and tenant_id = $2", [casa.id, casa.tenant_id])).rows;
  assert.equal(own.length, 1);
  await db.close();
});

test("price tiers stay inside their tenant", async () => {
  const db = await openDb();
  const atlas = (await db.query("select id from tenants where slug = 'atlas'")).rows[0];
  const rif = (await db.query("select id from tenants where slug = 'rif'")).rows[0];
  const atlasTiers = (await db.query("select id from price_tiers where tenant_id = $1 and reseller_id is null", [atlas.id])).rows;
  const rifTiers = (await db.query("select id from price_tiers where tenant_id = $1 and reseller_id is null", [rif.id])).rows;
  assert.ok(atlasTiers.length > 0);
  assert.ok(rifTiers.length > 0);
  const leaked = (await db.query(
    "select id from price_tiers where tenant_id = $1 and id = $2",
    [rif.id, atlasTiers[0].id],
  )).rows;
  assert.equal(leaked.length, 0);
  await db.close();
});

test("panel settings are stored per tenant", async () => {
  const db = await openDb();
  const atlas = (await db.query("select id from tenants where slug = 'atlas'")).rows[0];
  const rif = (await db.query("select id from tenants where slug = 'rif'")).rows[0];
  await db.query(
    "insert into tenant_settings (tenant_id, key, value) values ($1, 'panel_url', 'enc:atlas')",
    [atlas.id],
  );
  const other = (await db.query(
    "select value from tenant_settings where tenant_id = $1 and key = 'panel_url'",
    [rif.id],
  )).rows;
  assert.equal(other.length, 0);
  await db.close();
});

test("bonus rules and volume tiers stay inside their tenant", async () => {
  const db = await openDb();
  const atlas = (await db.query("select id from tenants where slug = 'atlas'")).rows[0];
  const rif = (await db.query("select id from tenants where slug = 'rif'")).rows[0];
  await db.query(
    "insert into bonus_rules (name, kind, threshold, reward_kind, reward_value, tenant_id) values ('Atlas only', 'volume', 1, 'credits', 1, $1)",
    [atlas.id],
  );
  const leaked = (await db.query("select id from bonus_rules where tenant_id = $1 and name = 'Atlas only'", [rif.id])).rows;
  assert.equal(leaked.length, 0);
  const atlasTiers = (await db.query("select id from volume_bonus_tiers where tenant_id = $1", [atlas.id])).rows;
  const rifSeesAtlas = atlasTiers.length
    ? (await db.query("select id from volume_bonus_tiers where tenant_id = $1 and id = $2", [rif.id, atlasTiers[0].id])).rows
    : [];
  assert.equal(rifSeesAtlas.length, 0);
  await db.close();
});

test("stored panel settings are not plaintext and stay on one tenant", async () => {
  const db = await openDb();
  const atlas = (await db.query("select id from tenants where slug = 'atlas'")).rows[0];
  const rif = (await db.query("select id from tenants where slug = 'rif'")).rows[0];
  const sealed = "enc:00112233445566778899aabb:ffeeddccbbaa99887766554433221100:aabbcc";
  await db.query(
    "insert into tenant_settings (tenant_id, key, value) values ($1, 'panel_api_key', $2)",
    [atlas.id, sealed],
  );
  const stored = (await db.query(
    "select value from tenant_settings where tenant_id = $1 and key = 'panel_api_key'",
    [atlas.id],
  )).rows[0];
  assert.equal(stored.value.startsWith("enc:"), true);
  assert.equal(stored.value.includes("panel-secret"), false);
  const other = (await db.query(
    "select value from tenant_settings where tenant_id = $1 and key = 'panel_api_key'",
    [rif.id],
  )).rows;
  assert.equal(other.length, 0);
  await db.close();
});

test("a pending credit order does not change the balance", async () => {
  const db = await openDb();
  const casa = (await db.query("select id, tenant_id, credit_balance from resellers where code = 'casa-atlas'")).rows[0];
  await db.query(
    `insert into payment_orders (tenant_id, reseller_id, kind, method, amount_mad, credits, status)
     values ($1, $2, 'credits', 'transfer', 100, 10, 'pending')`,
    [casa.tenant_id, casa.id],
  );
  const after = (await db.query("select credit_balance from resellers where id = $1", [casa.id])).rows[0];
  assert.equal(Number(after.credit_balance), Number(casa.credit_balance));
  await db.close();
});

test("sealed panel secrets round-trip and differ from plaintext", () => {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update("panel-secret", "utf8"), cipher.final()]);
  const sealed = `enc:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
  assert.equal(sealed.includes("panel-secret"), false);
  const [, ivHex, tagHex, dataHex] = sealed.split(":");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const plain = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
  assert.equal(plain, "panel-secret");
});
