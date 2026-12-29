import { randomBytes } from "node:crypto";
import { hashPassword } from "./password";
import { sql, withTransaction } from "./db";
import { getConnector } from "./connectors";
import { refreshExpired } from "./expiry";
import { audit } from "./audit";
import { assertCanCreateLine, maxConnections, settingNumber } from "./rules";
import { assertExclusiveCustomer } from "./ownership";

export type SaleResult = {
  subscriptionId: string;
  lineUsername: string;
  linePassword: string;
  expiresAt: string;
  login: string;
};

function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
}

function makeLinePassword(): string {
  return randomBytes(5).toString("hex");
}

export async function createSale(input: {
  resellerId: string;
  planId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deviceFingerprint?: string;
  login: string;
  password: string;
  createdVia: "link" | "manual";
  actorUserId?: string;
}): Promise<SaleResult> {
  await refreshExpired();
  const plan = (
    await sql<{ id: string; months: number; active: boolean }>(
      "select id, months, active from plans where id = $1",
      [input.planId],
    )
  )[0];
  if (!plan?.active) throw new Error("Formule indisponible");

  const reseller = (
    await sql<{ id: string; status: string; credit_balance: number; tenant_id: string | null }>(
      "select id, status, credit_balance, tenant_id from resellers where id = $1",
      [input.resellerId],
    )
  )[0];
  if (!reseller || reseller.status !== "active") throw new Error("Vendeur indisponible");
  if (reseller.credit_balance < plan.months) throw new Error("Crédits insuffisants");
  await assertCanCreateLine(input.resellerId);
  await assertExclusiveCustomer({
    resellerId: input.resellerId,
    tenantId: reseller.tenant_id,
    actorUserId: input.actorUserId,
    identity: {
      phone: input.customerPhone,
      email: input.customerEmail,
      login: input.login,
      device: input.createdVia === "link" ? input.deviceFingerprint : null,
    },
  });

  const existing = await sql("select id from users where login = $1", [input.login]);
  if (existing.length > 0) throw new Error("Identifiant déjà utilisé");

  const lineUsername = `${input.login}.${randomBytes(2).toString("hex")}`;
  const linePassword = makeLinePassword();
  const starts = new Date();
  const expires = addMonths(starts, plan.months);
  const connections = await maxConnections(reseller.tenant_id);
  const connector = await getConnector(reseller.tenant_id);
  const line = await connector.createLine({
    username: lineUsername,
    password: linePassword,
    months: plan.months,
    expiresAt: expires,
    maxConnections: connections,
  });

  try {
    const created = await withTransaction(async (q) => {
      const updated = await q<{ credit_balance: number }>(
        `update resellers set credit_balance = credit_balance - $1
         where id = $2 and credit_balance >= $1 and status = 'active'
         returning credit_balance`,
        [plan.months, input.resellerId],
      );
      if (updated.length === 0) throw new Error("Crédits insuffisants");
      const users = await q<{ id: string }>(
        `insert into users (login, password_hash, role, name, phone, tenant_id)
         values ($1, $2, 'customer', $3, $4, (select tenant_id from resellers where id = $5)) returning id`,
        [input.login, hashPassword(input.password), input.customerName, input.customerPhone, input.resellerId],
      );
      const subs = await q<{ id: string }>(
        `insert into subscriptions (
           customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
           line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via, max_connections, tenant_id, last_activity_at, device_label, customer_email, device_fingerprint
         ) values ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9,$10,$11,$12,$13,(select tenant_id from resellers where id = $2), now(), 'Appareil principal', $14, $15)
         returning id`,
        [
          users[0].id,
          input.resellerId,
          plan.id,
          input.customerName,
          input.customerPhone,
          line.username,
          line.password,
          line.lineId,
          starts.toISOString(),
          expires.toISOString(),
          plan.months,
          input.createdVia,
          connections,
          input.customerEmail?.trim() || null,
          input.createdVia === "link" ? input.deviceFingerprint || null : null,
        ],
      );
      await q(
        `insert into sale_events (reseller_id, subscription_id, kind, units) values ($1, $2, 'new', $3)`,
        [input.resellerId, subs[0].id, plan.months],
      );
      await q(
        `insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`,
        [input.resellerId, -plan.months, "Vente " + line.username, input.actorUserId ?? null],
      );
      return subs[0].id;
    });
    await audit(input.actorUserId ?? null, "create_line", `Ligne créée ${line.username}`, "subscription", created);
    return {
      subscriptionId: created,
      lineUsername: line.username,
      linePassword: line.password,
      expiresAt: expires.toISOString(),
      login: input.login,
    };
  } catch (error) {
    await connector.setLineEnabled(line.lineId, false).catch(() => undefined);
    throw error;
  }
}

export async function renewSale(input: {
  subscriptionId: string;
  planId: string;
  resellerId?: string;
  customerUserId?: string;
  actorUserId?: string;
}): Promise<{ expiresAt: string }> {
  await refreshExpired();
  const sub = (
    await sql<{
      id: string;
      reseller_id: string;
      customer_user_id: string | null;
      server_line_id: string | null;
      expires_at: string;
      status: string;
    }>("select id, reseller_id, customer_user_id, server_line_id, expires_at::text, status from subscriptions where id = $1", [
      input.subscriptionId,
    ])
  )[0];
  if (!sub) throw new Error("Abonnement introuvable");
  if (input.resellerId && sub.reseller_id !== input.resellerId) throw new Error("Ce client appartient à un autre vendeur");
  if (input.customerUserId && sub.customer_user_id !== input.customerUserId) throw new Error("forbidden");

  const plan = (
    await sql<{ months: number; active: boolean }>("select months, active from plans where id = $1", [input.planId])
  )[0];
  if (!plan?.active) throw new Error("Formule indisponible");

  const reseller = (
    await sql<{ status: string; credit_balance: number; tenant_id: string | null }>(
      "select status, credit_balance, tenant_id from resellers where id = $1",
      [sub.reseller_id],
    )
  )[0];
  if (!reseller || reseller.status !== "active") throw new Error("Vendeur indisponible");
  if (reseller.credit_balance < plan.months) throw new Error("Crédits insuffisants");

  const previousExpiry = sub.expires_at;
  const previousStatus = sub.status;
  const base = new Date(sub.expires_at) > new Date() ? new Date(sub.expires_at) : new Date();
  const expires = addMonths(base, plan.months);

  await withTransaction(async (q) => {
    const updated = await q(
      `update resellers set credit_balance = credit_balance - $1
       where id = $2 and credit_balance >= $1 and status = 'active'
       returning id`,
      [plan.months, sub.reseller_id],
    );
    if (updated.length === 0) throw new Error("Crédits insuffisants");
    await q(
      `update subscriptions
       set status = 'active', expires_at = $1, units = units + $2, plan_id = $3, last_activity_at = now()
       where id = $4`,
      [expires.toISOString(), plan.months, input.planId, sub.id],
    );
    await q(`insert into sale_events (reseller_id, subscription_id, kind, units) values ($1, $2, 'renew', $3)`, [
      sub.reseller_id,
      sub.id,
      plan.months,
    ]);
    await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
      sub.reseller_id,
      -plan.months,
      "Renouvellement",
      input.actorUserId ?? null,
    ]);
  });

  const connector = await getConnector(reseller.tenant_id);
  if (sub.server_line_id) {
    try {
      await connector.renewLine(sub.server_line_id, expires);
      await connector.setLineEnabled(sub.server_line_id, true);
    } catch (error) {
      await withTransaction(async (q) => {
        await q("update resellers set credit_balance = credit_balance + $1 where id = $2", [plan.months, sub.reseller_id]);
        await q(
          `update subscriptions set status = $1, expires_at = $2, units = units - $3 where id = $4`,
          [previousStatus, previousExpiry, plan.months, sub.id],
        );
        await q(
          `delete from sale_events
           where id = (
             select id from sale_events
             where subscription_id = $1 and kind = 'renew'
             order by sold_at desc
             limit 1
           )`,
          [sub.id],
        );
        await q(
          `insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`,
          [sub.reseller_id, plan.months, "Annulation renouvellement", input.actorUserId ?? null],
        );
      });
      throw error;
    }
  }

  await audit(input.actorUserId ?? null, "renew_line", "Ligne renouvelée", "subscription", sub.id);
  return { expiresAt: expires.toISOString() };
}

export async function createTrial(input: {
  resellerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  actorUserId: string;
}): Promise<SaleResult> {
  await refreshExpired();
  await assertCanCreateLine(input.resellerId);
  const reseller = (
    await sql<{ status: string; tenant_id: string | null }>("select status, tenant_id from resellers where id = $1", [input.resellerId])
  )[0];
  if (!reseller || reseller.status !== "active") throw new Error("Vendeur indisponible");
  await assertExclusiveCustomer({
    resellerId: input.resellerId,
    tenantId: reseller.tenant_id,
    actorUserId: input.actorUserId,
    identity: { phone: input.customerPhone, email: input.customerEmail },
  });
  const limit = Math.max(0, Math.floor(await settingNumber("trial_daily_limit", 5, reseller.tenant_id)));
  const used = await sql<{ n: string }>(
    `select count(*)::text as n from subscriptions
     where reseller_id = $1 and created_via = 'trial'
       and (created_at at time zone 'Africa/Casablanca')::date = (now() at time zone 'Africa/Casablanca')::date`,
    [input.resellerId],
  );
  if (Number(used[0]?.n ?? 0) >= limit) throw new Error("Limite d'essais du jour atteinte");
  const hours = Math.max(1, Math.floor(await settingNumber("trial_hours", 24, reseller.tenant_id)));
  const plan = (await sql<{ id: string }>("select id from plans where active = true order by sort_order limit 1"))[0];
  if (!plan) throw new Error("Formule indisponible");
  const login = `essai${randomBytes(3).toString("hex")}`;
  const password = randomBytes(4).toString("hex");
  const lineUsername = `${login}.trial`;
  const linePassword = makeLinePassword();
  const starts = new Date();
  const expires = new Date(starts.getTime() + hours * 3600 * 1000);
  const connections = await maxConnections(reseller.tenant_id);
  const connector = await getConnector(reseller.tenant_id);
  const line = await connector.createLine({
    username: lineUsername,
    password: linePassword,
    months: 0,
    expiresAt: expires,
    maxConnections: connections,
  });
  try {
    const created = await withTransaction(async (q) => {
      const users = await q<{ id: string }>(
        `insert into users (login, password_hash, role, name, phone, tenant_id)
         values ($1, $2, 'customer', $3, $4, (select tenant_id from resellers where id = $5)) returning id`,
        [login, hashPassword(password), input.customerName, input.customerPhone, input.resellerId],
      );
      const subs = await q<{ id: string }>(
        `insert into subscriptions (
           customer_user_id, reseller_id, plan_id, customer_name, customer_phone,
           line_username, line_password, server_line_id, status, starts_at, expires_at, units, created_via, is_trial, max_connections, tenant_id, last_activity_at, device_label
         ) values ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9,$10,1,'trial', true, $11, (select tenant_id from resellers where id = $2), now(), 'Appareil principal')
         returning id`,
        [
          users[0].id,
          input.resellerId,
          plan.id,
          input.customerName,
          input.customerPhone,
          line.username,
          line.password,
          line.lineId,
          starts.toISOString(),
          expires.toISOString(),
          connections,
        ],
      );
      return subs[0].id;
    });
    await audit(input.actorUserId, "create_trial", `Essai créé ${line.username}`, "subscription", created);
    return {
      subscriptionId: created,
      lineUsername: line.username,
      linePassword: line.password,
      expiresAt: expires.toISOString(),
      login,
    };
  } catch (error) {
    await connector.setLineEnabled(line.lineId, false).catch(() => undefined);
    throw error;
  }
}

export async function convertTrial(input: {
  subscriptionId: string;
  planId: string;
  resellerId: string;
  actorUserId: string;
}): Promise<void> {
  const sub = (
    await sql<{ id: string; is_trial: boolean; reseller_id: string }>(
      "select id, is_trial, reseller_id from subscriptions where id = $1",
      [input.subscriptionId],
    )
  )[0];
  if (!sub || !sub.is_trial || sub.reseller_id !== input.resellerId) throw new Error("Essai introuvable");
  await sql("update subscriptions set is_trial = false where id = $1", [sub.id]);
  await renewSale({
    subscriptionId: sub.id,
    planId: input.planId,
    resellerId: input.resellerId,
    actorUserId: input.actorUserId,
  });
  await sql("update subscriptions set trial_converted_at = now(), created_via = 'trial' where id = $1", [sub.id]);
  await audit(input.actorUserId, "convert_trial", "Essai converti en abonnement", "subscription", sub.id);
}

export function newResellerCode(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 18);
  return `${slug || "vendeur"}-${randomBytes(2).toString("hex")}`;
}
