export function normalizeMac(raw: string): string | null {
  const hex = raw.trim().toUpperCase().replace(/[^0-9A-F]/g, "");
  if (hex.length !== 12 || !/^[0-9A-F]{12}$/.test(hex)) return null;
  return hex.match(/.{2}/g)!.join(":");
}

export function remainingTime(expiresAt: Date, now = new Date()): { seconds: number; days: number; hours: number; label: string } {
  const ms = Math.max(0, expiresAt.getTime() - now.getTime());
  const seconds = Math.floor(ms / 1000);
  const totalHours = Math.floor(seconds / 3600);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return { seconds, days, hours, label: `${days} j ${hours} h` };
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
}

export function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("fr-MA", {
    timeZone: "Africa/Casablanca",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}
