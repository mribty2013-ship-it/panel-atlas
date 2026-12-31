import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import {
  codeAttemptsBlocked,
  createStoreRenewalRequest,
  findLiveAccessBySecret,
  hashStoreSecret,
  newStoreCode,
  openStoreSession,
  recordCodeAttempt,
  sessionAccess,
  storeTestAllowed,
  type StoreQuery,
} from "../src/lib/store-access";

function queryOf(db: PGlite): StoreQuery {
  return async (text, params = []) => (await db.query(text, params)).rows as never;
}

async function openDb() {
  const db = new PGlite();
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const files = (await readdir("migrations")).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("store test mode cannot be enabled on a live deployment", () => {
  assert.equal(storeTestAllowed({ NODE_ENV: "production", DATABASE_URL: "postgres://example" }), false);
  assert.equal(storeTestAllowed({ NODE_ENV: "development", CURSOR_APP_ID: "app" }), false);
  assert.equal(storeTestAllowed({ NODE_ENV: "development" }), true);
});

test("a store stays closed without a live access from the owning seller", async () => {
  const db = await openDb();
  const casa = (await db.query<{ id: string; tenant_id: string }>("select id, tenant_id from resellers where code = 'casa-atlas'")).rows[0];
  const rabat = (await db.query<{ id: string }>("select id from resellers where code = 'rabat-atlas'")).rows[0];
  const secret = newStoreCode();
  await db.query(
    `insert into store_accesses (tenant_id, reseller_id, kind, secret_hash, expires_at)
     values ($1, $2, 'code', $3, now() + interval '7 days')`,
    [casa.tenant_id, casa.id, hashStoreSecret(secret)],
  );
  const query = queryOf(db);
  const live = await findLiveAccessBySecret(casa.id, secret, query);
  const other = await findLiveAccessBySecret(rabat.id, secret, query);
  assert.equal(Boolean(live), true);
  assert.equal(other, null);
  const session = await openStoreSession(live!, query);
  assert.equal(Boolean(await sessionAccess(casa.id, session, query)), true);
  assert.equal(await sessionAccess(rabat.id, session, query), null);

  await db.query("update store_accesses set revoked_at = now() where reseller_id = $1", [casa.id]);
  await db.query("delete from store_access_sessions where access_id = $1", [live!.id]);
  assert.equal(await findLiveAccessBySecret(casa.id, secret, query), null);
  assert.equal(await sessionAccess(casa.id, session, query), null);
  await db.close();
});

test("a boutique renewal request does not debit credits until the seller validates", async () => {
  const db = await openDb();
  const line = (await db.query<{ id: string; reseller_id: string; tenant_id: string; expires_at: string }>(
    "select id, reseller_id, tenant_id, expires_at::text from subscriptions where line_username = 'casa.client'",
  )).rows[0];
  const plan = (await db.query<{ id: string; months: number }>("select id, months from plans where code = 'm1'")).rows[0];
  const before = (await db.query<{ credit_balance: number }>("select credit_balance from resellers where id = $1", [line.reseller_id])).rows[0];
  const query = queryOf(db);
  const requestId = await createStoreRenewalRequest({
    tenantId: line.tenant_id,
    resellerId: line.reseller_id,
    subscriptionId: line.id,
    planId: plan.id,
    accessId: null,
    query,
  });
  assert.equal(Boolean(requestId), true);
  const other = (await db.query<{ id: string; tenant_id: string }>("select id, tenant_id from resellers where code = 'rabat-atlas'")).rows[0];
  const foreign = await createStoreRenewalRequest({
    tenantId: other.tenant_id,
    resellerId: other.id,
    subscriptionId: line.id,
    planId: plan.id,
    accessId: null,
    query,
  });
  assert.equal(foreign, null);
  const afterRequest = (await db.query<{ credit_balance: number }>("select credit_balance from resellers where id = $1", [line.reseller_id])).rows[0];
  const expiry = (await db.query<{ expires_at: string }>("select expires_at::text from subscriptions where id = $1", [line.id])).rows[0];
  assert.equal(afterRequest.credit_balance, before.credit_balance);
  assert.equal(expiry.expires_at, line.expires_at);

  const stolen = (await db.query(
    `update store_renewal_requests set status = 'approved'
     where id = $1 and reseller_id = $2 and tenant_id = $3 and status = 'pending'
     returning id`,
    [requestId, other.id, other.tenant_id],
  )).rows;
  assert.equal(stolen.length, 0);

  await db.query(
    "update resellers set credit_balance = credit_balance - $1 where id = $2 and credit_balance >= $1",
    [plan.months, line.reseller_id],
  );
  await db.query(
    `update store_renewal_requests set status = 'approved', decided_at = now()
     where id = $1 and reseller_id = $2 and status = 'pending'`,
    [requestId, line.reseller_id],
  );
  const after = (await db.query<{ credit_balance: number }>("select credit_balance from resellers where id = $1", [line.reseller_id])).rows[0];
  assert.equal(after.credit_balance, before.credit_balance - plan.months);
  await db.close();
});

test("store code attempts are counted per address", async () => {
  const db = await openDb();
  const query = queryOf(db);
  assert.equal(await codeAttemptsBlocked("203.0.113.8", query), false);
  for (let i = 0; i < 8; i += 1) {
    await recordCodeAttempt("203.0.113.8", query);
  }
  assert.equal(await codeAttemptsBlocked("203.0.113.8", query), true);
  assert.equal(await codeAttemptsBlocked("203.0.113.9", query), false);
  await db.close();
});
