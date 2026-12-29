import { sql } from "./db";
import { audit } from "./audit";
import { tenantSettingNumber } from "./tenant-settings";
import { MacTransferError, transferMacLine } from "./mac-transfer";
import { normalizeMac } from "./mac";
import { exceptionQuota, macTransferEnabledForLine } from "./mac-access";

export type TicketStatus = "ouvert" | "approuve" | "refuse" | "escalade";

async function notify(userId: string, body: string, href: string, dedupe: string): Promise<void> {
  await sql(
    `insert into notifications (user_id, kind, body, href, dedupe_key)
     values ($1, 'ticket', $2, $3, $4)
     on conflict (user_id, dedupe_key) do nothing`,
    [userId, body, href, dedupe],
  );
}

async function userIdForReseller(resellerId: string): Promise<string | null> {
  const row = (await sql<{ user_id: string }>("select user_id from resellers where id = $1", [resellerId]))[0];
  return row?.user_id ?? null;
}

async function adminUserIds(tenantId: string | null): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    "select id from users where role = 'admin' and coalesce(is_platform, false) = false and tenant_id = $1",
    [tenantId],
  );
  return rows.map((row) => row.id);
}

export async function grossisteQuota(grossisteId: string, tenantId: string | null): Promise<{
  active: number;
  quota: number;
  used: number;
  remaining: number;
}> {
  const active = Number(
    (
      await sql<{ n: string }>(
        `select count(*)::text as n
         from subscriptions
         where status = 'active'
           and (reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1))`,
        [grossisteId],
      )
    )[0]?.n ?? 0,
  );
  const per = Math.max(0, Math.floor(await tenantSettingNumber(tenantId, "mac_exception_per_1000", 1)));
  const quota = exceptionQuota(active, per);
  const used = Number(
    (
      await sql<{ n: string }>(
        `select count(*)::text as n
         from tickets
         where kind = 'mac_exception' and status = 'approuve'
           and decided_by = (select user_id from resellers where id = $1)
           and decided_at >= date_trunc('month', now() at time zone 'Africa/Casablanca') at time zone 'Africa/Casablanca'`,
        [grossisteId],
      )
    )[0]?.n ?? 0,
  );
  return { active, quota, used, remaining: Math.max(0, quota - used) };
}

export async function openTicket(input: {
  tenantId: string | null;
  openerUserId: string;
  openerResellerId: string | null;
  parentResellerId: string | null;
  kind: "mac_exception" | "credit" | "problem";
  reason: string;
  subscriptionId?: string | null;
  oldMac?: string | null;
  newMac?: string | null;
  deviceKey?: string | null;
}): Promise<string> {
  const reason = input.reason.trim();
  if (reason.length < 8) throw new Error("Le motif doit contenir au moins 8 caractères.");
  let newMac = input.newMac ?? null;
  if (input.kind === "mac_exception") {
    newMac = normalizeMac(input.newMac ?? "");
    if (!newMac || !input.subscriptionId) throw new Error("MAC ou appareil manquant.");
  }
  const assignee = input.parentResellerId;
  const status: TicketStatus = assignee ? "ouvert" : "escalade";
  const row = (
    await sql<{ id: string }>(
      `insert into tickets (
         tenant_id, kind, status, opener_user_id, opener_reseller_id, assignee_reseller_id,
         subscription_id, old_mac, new_mac, device_key, reason
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       returning id`,
      [
        input.tenantId,
        input.kind,
        status,
        input.openerUserId,
        input.openerResellerId,
        assignee,
        input.subscriptionId ?? null,
        input.oldMac ?? null,
        newMac,
        input.deviceKey ?? null,
        reason,
      ],
    )
  )[0];
  await audit(input.openerUserId, "ticket_open", `${input.kind}: ${reason}`, "ticket", row.id);
  if (assignee) {
    const parentUser = await userIdForReseller(assignee);
    if (parentUser) await notify(parentUser, "Nouvelle demande à traiter.", "/reseller/tickets", `ticket:${row.id}:open`);
  } else {
    for (const adminId of await adminUserIds(input.tenantId)) {
      await notify(adminId, "Nouvelle demande escaladée.", "/admin/tickets", `ticket:${row.id}:admin`);
    }
  }
  return row.id;
}

export async function commentTicket(ticketId: string, userId: string, body: string): Promise<void> {
  const text = body.trim();
  if (text.length < 2) throw new Error("Commentaire trop court.");
  await sql("insert into ticket_comments (ticket_id, author_user_id, body) values ($1, $2, $3)", [ticketId, userId, text]);
  await audit(userId, "ticket_comment", text, "ticket", ticketId);
}

async function loadTicket(id: string) {
  return (
    await sql<{
      id: string;
      tenant_id: string | null;
      kind: string;
      status: TicketStatus;
      opener_user_id: string;
      opener_reseller_id: string | null;
      assignee_reseller_id: string | null;
      subscription_id: string | null;
      new_mac: string | null;
      device_key: string | null;
      reason: string;
    }>("select * from tickets where id = $1", [id])
  )[0];
}

export async function decideTicket(input: {
  ticketId: string;
  actorUserId: string;
  actorResellerId: string | null;
  isAdmin: boolean;
  decision: "approve" | "reject" | "escalate";
  comment?: string;
}): Promise<void> {
  const ticket = await loadTicket(input.ticketId);
  if (!ticket) throw new Error("Ticket introuvable.");
  if (ticket.status !== "ouvert" && ticket.status !== "escalade") throw new Error("Ce ticket est déjà clos.");

  if (!input.isAdmin) {
    if (!input.actorResellerId || ticket.assignee_reseller_id !== input.actorResellerId || ticket.status !== "ouvert") {
      throw new Error("Ce ticket n'est pas dans votre réseau.");
    }
    const parent = (
      await sql<{ parent_reseller_id: string | null }>("select parent_reseller_id from resellers where id = $1", [input.actorResellerId])
    )[0];
    if (parent?.parent_reseller_id) throw new Error("Seul le grossiste peut traiter une exception.");
    if (ticket.subscription_id) {
      const inside = await sql(
        `select s.id from subscriptions s
         join resellers r on r.id = s.reseller_id
         where s.id = $1 and (s.reseller_id = $2 or r.parent_reseller_id = $2)`,
        [ticket.subscription_id, input.actorResellerId],
      );
      if (inside.length === 0) throw new Error("Cette ligne n'est pas dans votre réseau.");
    }
  } else {
    if (ticket.status !== "escalade") throw new Error("Ce ticket attend d'abord le grossiste.");
  }

  if (ticket.kind === "mac_exception" && ticket.subscription_id && !(await macTransferEnabledForLine(ticket.subscription_id))) {
    throw new Error("Le transfert de MAC est désactivé.");
  }

  if (input.comment?.trim()) await commentTicket(ticket.id, input.actorUserId, input.comment);

  if (input.decision === "escalate") {
    if (input.isAdmin) throw new Error("L'administrateur décide, il n'escalade pas.");
    await sql("update tickets set status = 'escalade', assignee_reseller_id = null where id = $1", [ticket.id]);
    await audit(input.actorUserId, "ticket_escalate", ticket.reason, "ticket", ticket.id);
    for (const adminId of await adminUserIds(ticket.tenant_id)) {
      await notify(adminId, "Une demande a été escaladée.", "/admin/tickets", `ticket:${ticket.id}:escalade`);
    }
    return;
  }

  if (input.decision === "reject") {
    await sql(
      "update tickets set status = 'refuse', decided_by = $1, decided_at = now() where id = $2",
      [input.actorUserId, ticket.id],
    );
    await audit(input.actorUserId, "ticket_refuse", ticket.reason, "ticket", ticket.id);
    await notify(ticket.opener_user_id, "Votre demande a été refusée.", ticket.opener_reseller_id ? "/reseller/tickets" : "/admin/tickets", `ticket:${ticket.id}:refuse`);
    return;
  }

  if (!input.isAdmin) {
    const quota = await grossisteQuota(input.actorResellerId!, ticket.tenant_id);
    if (quota.quota <= 0) throw new Error("Aucun quota d'exception. Escaladez vers le propriétaire.");
    if (quota.remaining <= 0) throw new Error("Quota d'exceptions atteint ce mois. Escaladez vers le propriétaire.");
  }

  if (ticket.kind === "mac_exception") {
    if (!ticket.subscription_id || !ticket.new_mac) throw new MacTransferError("Ticket MAC incomplet.");
    await transferMacLine({
      subscriptionId: ticket.subscription_id,
      newMac: ticket.new_mac,
      deviceKey: ticket.device_key,
      actor: { userId: input.actorUserId, role: input.isAdmin ? "admin" : "reseller", isAdmin: input.isAdmin },
      overrideReason: ticket.reason,
      exceptionApproved: true,
    });
  }

  await sql(
    "update tickets set status = 'approuve', decided_by = $1, decided_at = now() where id = $2",
    [input.actorUserId, ticket.id],
  );
  await audit(input.actorUserId, "ticket_approve", `${ticket.kind}: ${ticket.reason}`, "ticket", ticket.id);
  await notify(ticket.opener_user_id, "Votre demande a été approuvée.", "/reseller/tickets", `ticket:${ticket.id}:ok`);
}
