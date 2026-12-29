const TZ = "Africa/Casablanca";

export function currentPeriod(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export function periodBounds(period: string): { start: string; end: string } {
  const [year, month] = period.split("-").map(Number);
  const start = `${period}-01`;
  const end = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { start, end };
}

export function shiftPeriod(period: string, delta: number): string {
  const [year, month] = period.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function recentPeriods(count: number, from = currentPeriod()): string[] {
  return Array.from({ length: count }, (_, i) => shiftPeriod(from, i - (count - 1)));
}

export function formatMad(value: number, locale: "fr" | "ar" = "fr"): string {
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-MA" : "fr-MA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${formatted} DH`;
}

export function formatInt(value: number, locale: "fr" | "ar" = "fr"): string {
  return new Intl.NumberFormat(locale === "ar" ? "ar-MA" : "fr-MA").format(value);
}
