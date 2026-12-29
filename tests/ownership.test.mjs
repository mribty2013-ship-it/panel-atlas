import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";

async function openDb() {
  const db = new PGlite();
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const files = (await readdir("migrations")).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("signup tokens are unguessable and distinct from public codes", async () => {
  const db = await openDb();
  const rows = (await db.query("select code, signup_token from resellers")).rows;
  assert.ok(rows.length >= 4);
  for (const row of rows) {
    assert.match(row.signup_token, /^[a-f0-9]{64}$/);
    assert.notEqual(row.signup_token, row.code);
  }
  const casa = rows.find((row) => row.code === "casa-atlas");
  const byCode = (await db.query("select id from resellers where signup_token = $1 and signup_revoked = false", [casa.code])).rows;
  assert.equal(byCode.length, 0);
  await db.close();
});

test("a customer phone stays bound to the reseller who created the line", async () => {
  const db = await openDb();
  const owner = (await db.query("select reseller_id from subscriptions where customer_phone = '0666666666'")).rows[0];
  const other = (await db.query("select id from resellers where code = 'rabat-atlas'")).rows[0];
  assert.ok(owner);
  assert.notEqual(owner.reseller_id, other.id);
  const clash = (await db.query(
    "select id from subscriptions where customer_phone = '0666666666' and reseller_id = $1",
    [other.id],
  )).rows;
  assert.equal(clash.length, 0);
  await db.close();
});

test("reseller_id cannot change unless a transfer is explicitly allowed", async () => {
  const db = await openDb();
  const line = (await db.query("select id, reseller_id from subscriptions where line_username = 'casa.client'")).rows[0];
  const other = (await db.query("select id from resellers where code = 'rabat-atlas'")).rows[0];
  await assert.rejects(() => db.query("update subscriptions set reseller_id = $1 where id = $2", [other.id, line.id]));
  await db.transaction(async (tx) => {
    await tx.query("select set_config('panel.allow_transfer', '1', true)");
    await tx.query("update subscriptions set reseller_id = $1 where id = $2", [other.id, line.id]);
  });
  const moved = (await db.query("select reseller_id from subscriptions where id = $1", [line.id])).rows[0];
  assert.equal(moved.reseller_id, other.id);
  await db.close();
});

test("a mini-grossiste query cannot read another reseller customer", async () => {
  const db = await openDb();
  const mini = (await db.query("select id from resellers where code = 'casa-nord'")).rows[0];
  const visible = (await db.query(
    `select customer_phone from subscriptions
     where reseller_id = $1 and customer_phone = '0666666666'`,
    [mini.id],
  )).rows;
  assert.equal(visible.length, 0);
  await db.close();
});

test("revoking a signup token hides the public link", async () => {
  const db = await openDb();
  const row = (await db.query("select id, signup_token from resellers where code = 'fes-atlas'")).rows[0];
  await db.query("update resellers set signup_revoked = true where id = $1", [row.id]);
  const open = (await db.query(
    "select id from resellers where signup_token = $1 and signup_revoked = false and status = 'active'",
    [row.signup_token],
  )).rows;
  assert.equal(open.length, 0);
  await db.close();
});
