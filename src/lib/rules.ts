import { sql } from "./db";
import { balanceOwed } from "./billing";
import { currentPeriod } from "./period";
import { dueDateFor, paymentDueDay } from "./collections";

export async function settingNumber(key: string, fallback: number, tenantId: string | null = null): Promise<number> {
  const { tenantSettingNumber } = await import("./tenant-settings");
  return tenantSettingNumber(tenantId, key, fallback);
}

export async function maxConnections(tenantId: string | null = null): Promise<number> {
  const value = Math.floor(await settingNumber("max_connections", 1, tenantId));
  return Math.min(10, Math.max(1, value));
}

function todayStamp(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export async function overdueState(resellerId: string): Promise<{
  owed: number;
  daysLate: number;
  warn: boolean;
  blocked: boolean;
  dueDate: string;
}> {
  const tenantId = (await sql<{ tenant_id: string | null }>("select tenant_id from resellers where id = $1", [resellerId]))[0]?.tenant_id ?? null;
  const owed = await balanceOwed(resellerId);
  const dueDate = dueDateFor(currentPeriod(), await paymentDueDay(tenantId));
  const today = todayStamp();
  const daysLate = owed > 0.009 && today > dueDate ? daysBetween(dueDate, today) : 0;
  const warnDays = await settingNumber("overdue_warn_days", 3, tenantId);
  const blockDays = await settingNumber("overdue_block_days", 15, tenantId);
  return {
    owed: Math.max(0, owed),
    daysLate,
    warn: daysLate >= warnDays,
    blocked: daysLate > blockDays,
    dueDate,
  };
}

export async function assertCanCreateLine(resellerId: string): Promise<void> {
  const state = await overdueState(resellerId);
  if (state.blocked) {
    throw new Error("Création bloquée: solde en retard");
  }
}
