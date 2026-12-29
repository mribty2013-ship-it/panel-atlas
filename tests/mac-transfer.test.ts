import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { exceptionQuota } from "../src/lib/mac-access";
import { normalizeMac, remainingTime } from "../src/lib/mac";
import { MacTransferError, transferMacLine, type QueryFn } from "../src/lib/mac-transfer";
import type { IptvConnector } from "../src/lib/connectors";

async function openDb() {
  const db = new PGlite();
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const files = (await readdir("migrations")).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

function queryOf(db: PGlite): QueryFn {
  return async (text, params = []) => (await db.query(text, params)).rows as never;
}

function memoryConnector() {
  const macs = new Map<string, boolean>();
  const connector = {
    async disableMac(_lineId: string, mac: string) {
      macs.set(mac, false);
    },
    async bindMac(_lineId: string, mac: string) {
      macs.set(mac, true);
    },
    async macEnabled(mac: string) {
      return macs.get(mac) ?? false;
    },
  };
  return { macs, connector: connector as unknown as IptvConnector };
}

test("MAC helpers and exception quota", () => {
  assert.equal(normalizeMac("001a79c5a001"), "00:1A:79:C5:A0:01");
  assert.equal(normalizeMac("bad"), null);
  const remaining = remainingTime(new Date(Date.now() + 90000_000));
  assert.ok(remaining.seconds > 0);
  assert.equal(exceptionQuota(999, 1), 0);
  assert.equal(exceptionQuota(1000, 1), 1);
  assert.equal(exceptionQuota(35000, 1), 35);
  assert.equal(exceptionQuota(5000, 0), 0);
});

test("MAC transfer keeps remaining time, disables the old MAC, and spends no credit", async () => {
  const db = await openDb();
  const query = queryOf(db);
  const line = (await db.query<{ id: string; expires_at: string; credit_balance: number; plan_id: string; max_connections: number }>(
    `select s.id, s.expires_at::text, r.credit_balance, s.plan_id, s.max_connections
     from subscriptions s join resellers r on r.id = s.reseller_id
     where s.line_username = 'casa.client'`,
  )).rows[0];
  const actor = (await db.query<{ id: string }>("select id from users where login = 'casa'")).rows[0];
  const { macs, connector } = memoryConnector();
  const before = new Date(line.expires_at).getTime();
  const result = await transferMacLine({
    subscriptionId: line.id,
    newMac: "00:1A:79:C5:A0:99",
    actor: { userId: actor.id, role: "reseller", isAdmin: false },
    query,
    connector,
    limit: 1,
    cooldownHours: 0,
  });
  const after = (await db.query<{ device_mac: string; expires_at: string; plan_id: string; max_connections: number; credit_balance: number }>(
    `select s.device_mac, s.expires_at::text, s.plan_id, s.max_connections, r.credit_balance
     from subscriptions s join resellers r on r.id = s.reseller_id where s.id = $1`,
    [line.id],
  )).rows[0];
  assert.equal(result.oldMac, "00:1A:79:C5:A0:01");
  assert.equal(after.device_mac, "00:1A:79:C5:A0:99");
  assert.equal(new Date(after.expires_at).getTime(), before);
  assert.equal(after.plan_id, line.plan_id);
  assert.equal(after.max_connections, line.max_connections);
  assert.equal(after.credit_balance, line.credit_balance);
  assert.equal(macs.get("00:1A:79:C5:A0:01"), false);
  assert.equal(macs.get("00:1A:79:C5:A0:99"), true);

  await assert.rejects(
    () =>
      transferMacLine({
        subscriptionId: line.id,
        newMac: "00:1A:79:C5:A0:77",
        actor: { userId: actor.id, role: "reseller", isAdmin: false },
        query,
        connector,
        limit: 1,
        cooldownHours: 0,
      }),
    (error: unknown) => error instanceof MacTransferError && /Dernier transfert/.test(error.message),
  );

  await transferMacLine({
    subscriptionId: line.id,
    newMac: "00:1A:79:C5:A0:77",
    actor: { userId: actor.id, role: "reseller", isAdmin: false },
    query,
    connector,
    limit: 1,
    cooldownHours: 0,
    exceptionApproved: true,
    overrideReason: "Appareil remplacé après panne",
  });
  const moved = (await db.query<{ device_mac: string }>("select device_mac from subscriptions where id = $1", [line.id])).rows[0];
  assert.equal(moved.device_mac, "00:1A:79:C5:A0:77");
  await db.close();
});

test("MAC transfer stays off until the tenant enables it", async () => {
  const db = await openDb();
  const flag = (await db.query<{ value: string }>("select value from settings where key = 'mac_transfer_enabled'")).rows[0];
  assert.equal(flag.value, "0");
  const tenantFlag = (await db.query("select value from tenant_settings where key = 'mac_transfer_enabled'")).rows;
  assert.equal(tenantFlag.length, 0);
  await db.close();
});
