import { sql } from "./db";
import { currentPeriod } from "./period";
import { balanceOwed, monthBill, volumeBonusMad } from "./billing";

export type PayStatus = "paid" | "due" | "late";

export type CollectionRow = {
  id: string;
  name: string;
  sales: number;
  dueMonth: number;
  paid: number;
  remaining: number;
  owed: number;
  dueDate: string;
  bonus: number;
  bonusLabel: string;
  status: PayStatus;
};

export async function paymentDueDay(tenantId: string | null = null): Promise<number> {
  const { tenantSettingNumber } = await import("./tenant-settings");
  const day = await tenantSettingNumber(tenantId, "payment_due_day", 20);
  if (!Number.isFinite(day) || day < 1) return 20;
  return Math.min(28, Math.floor(day));
}

export function dueDateFor(period: string, day: number): string {
  return `${period}-${String(day).padStart(2, "0")}`;
}

function todayStamp(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function collectionRows(opts: {
  parentId: string | null;
  tenantId?: string | null;
  period?: string;
  sort?: string;
}): Promise<CollectionRow[]> {
  const period = opts.period ?? currentPeriod();
  if (!opts.parentId && !opts.tenantId) return [];
  const tenantId =
    opts.tenantId ??
    (opts.parentId
      ? (await sql<{ tenant_id: string | null }>("select tenant_id from resellers where id = $1", [opts.parentId]))[0]?.tenant_id ?? null
      : null);
  const day = await paymentDueDay(tenantId);
  const dueDate = dueDateFor(period, day);
  const today = todayStamp();
  const people = await sql<{ id: string; name: string }>(
    opts.parentId
      ? `select r.id, u.name from resellers r join users u on u.id = r.user_id
         where r.parent_reseller_id = $1 and ($2::uuid is null or r.tenant_id = $2) order by u.name`
      : `select r.id, u.name from resellers r join users u on u.id = r.user_id
         where r.parent_reseller_id is null and r.tenant_id = $1 order by u.name`,
    opts.parentId ? [opts.parentId, tenantId] : [tenantId],
  );
  const rows: CollectionRow[] = [];
  for (const person of people) {
    const bill = await monthBill(person.id, period);
    const owed = await balanceOwed(person.id);
    const bonus = await volumeBonusMad(opts.parentId, bill.sales, tenantId);
    const remaining = Math.max(0, bill.due);
    let status: PayStatus = "due";
    if (remaining <= 0.009) status = "paid";
    else if (today > dueDate) status = "late";
    rows.push({
      id: person.id,
      name: person.name,
      sales: bill.sales,
      dueMonth: bill.gross - bill.bonusMad,
      paid: bill.payments,
      remaining,
      owed: Math.max(0, owed),
      dueDate,
      bonus: bonus.amount,
      bonusLabel: bonus.label,
      status,
    });
  }
  const sort = opts.sort ?? "owed";
  const rank = { late: 0, due: 1, paid: 2 };
  rows.sort((a, b) => {
    if (sort === "volume") return b.sales - a.sales;
    if (sort === "status") return rank[a.status] - rank[b.status] || b.remaining - a.remaining;
    return b.remaining - a.remaining || b.owed - a.owed;
  });
  return rows;
}
