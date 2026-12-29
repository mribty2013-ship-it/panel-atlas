import { sql } from "./db";
import { followCounts } from "./followup";
import { overdueState, settingNumber } from "./rules";
import { currentPeriod } from "./period";

async function push(userId: string, kind: string, body: string, href: string, dedupe: string): Promise<void> {
  await sql(
    `insert into notifications (user_id, kind, body, href, dedupe_key)
     values ($1, $2, $3, $4, $5)
     on conflict (user_id, dedupe_key) do nothing`,
    [userId, kind, body, href, dedupe],
  );
}

export async function refreshNotifications(user: {
  id: string;
  role: string;
  resellerId: string | null;
  parentResellerId: string | null;
}): Promise<void> {
  if (user.role !== "reseller" || !user.resellerId) return;
  const period = currentPeriod();
  const kind = user.parentResellerId ? "mini" : "grossiste";
  const counts = await followCounts(kind, user.resellerId);
  if (counts.soon > 0) {
    await push(
      user.id,
      "expiry",
      `${counts.soon} ligne(s) expirent sous ${counts.days} jours.`,
      "/reseller/relances?filtre=soon",
      `expiry:${period}:${counts.soon}`,
    );
  }
  const credits = await sql<{ credit_balance: number; tenant_id: string | null }>(
    "select credit_balance, tenant_id from resellers where id = $1",
    [user.resellerId],
  );
  const low = await settingNumber("low_credit", 80, credits[0]?.tenant_id ?? null);
  if ((credits[0]?.credit_balance ?? 0) <= low) {
    await push(
      user.id,
      "credit",
      `Crédits bas: ${credits[0]?.credit_balance ?? 0} restants.`,
      "/reseller/credits",
      `credit:${period}:${credits[0]?.credit_balance ?? 0}`,
    );
  }
  const overdue = await overdueState(user.resellerId);
  if (overdue.owed > 0) {
    await push(
      user.id,
      "payment",
      `Paiement à régler avant le ${overdue.dueDate}.`,
      "/reseller/releve",
      `payment:${period}`,
    );
  }
  const bonus = await sql<{ n: string }>(
    `select count(*)::text as n from bonus_awards
     where reseller_id = $1 and period = $2 and status = 'granted'`,
    [user.resellerId, period],
  );
  if (Number(bonus[0]?.n ?? 0) > 0) {
    await push(user.id, "bonus", "Un bonus a été accordé ce mois.", "/reseller/releve", `bonus:${period}`);
  }
}

export async function unreadCount(userId: string): Promise<number> {
  const rows = await sql<{ n: string }>(
    "select count(*)::text as n from notifications where user_id = $1 and read_at is null",
    [userId],
  );
  return Number(rows[0]?.n ?? 0);
}
