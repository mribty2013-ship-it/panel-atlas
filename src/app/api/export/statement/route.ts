import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { currentPeriod, formatMad } from "@/lib/period";
import { balanceOwed, monthBill } from "@/lib/billing";
import { statementPdf } from "@/lib/pdf";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const url = new URL(request.url);
  const period = url.searchParams.get("period") || currentPeriod();
  const format = url.searchParams.get("format") === "pdf" ? "pdf" : "csv";
  let resellerId = url.searchParams.get("reseller") || "";
  if (user.role === "reseller") resellerId = user.resellerId || "";
  if (user.role !== "admin" && user.role !== "reseller") return new Response("forbidden", { status: 403 });
  if (!resellerId) return new Response("missing reseller", { status: 400 });
  if (user.role === "admin") {
    if (user.isPlatform || !user.tenantId) return new Response("forbidden", { status: 403 });
    const owned = await sql("select id from resellers where id = $1 and tenant_id = $2", [resellerId, user.tenantId]);
    if (owned.length === 0) return new Response("forbidden", { status: 403 });
  }
  if (user.role === "reseller" && resellerId !== user.resellerId) {
    const child = await sql("select id from resellers where id = $1 and parent_reseller_id = $2", [resellerId, user.resellerId]);
    if (child.length === 0) return new Response("forbidden", { status: 403 });
  }

  const reseller = (
    await sql<{ name: string }>(`select u.name from resellers r join users u on u.id = r.user_id where r.id = $1`, [resellerId])
  )[0];
  if (!reseller) return new Response("not found", { status: 404 });
  const bill = await monthBill(resellerId, period);
  const owed = await balanceOwed(resellerId);
  const lines = [
    ["revendeur", reseller.name],
    ["periode", period],
    ["vendus", String(bill.sales)],
    ["mois_factures", String(bill.units)],
    ["palier", bill.tierLabel],
    ["prix_unitaire", bill.unitPrice.toFixed(2)],
    ["montant_brut", bill.gross.toFixed(2)],
    ["bonus", bill.bonusMad.toFixed(2)],
    ["paiements", bill.payments.toFixed(2)],
    ["reste_mois", bill.due.toFixed(2)],
    ["solde_du", owed.toFixed(2)],
  ];
  if (format === "csv") {
    const csv = "\uFEFF" + lines.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="releve-${period}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  }
  const pdf = statementPdf([
    "Panel Atlas - Releve mensuel",
    `Revendeur: ${reseller.name}`,
    `Periode: ${period}`,
    `Vendus: ${bill.sales}`,
    `Mois factures: ${bill.units}`,
    `Palier: ${bill.tierLabel}`,
    `Prix unitaire: ${formatMad(bill.unitPrice)}`,
    `Montant brut: ${formatMad(bill.gross)}`,
    `Bonus: ${formatMad(bill.bonusMad)}`,
    `Paiements: ${formatMad(bill.payments)}`,
    `Reste du mois: ${formatMad(bill.due)}`,
    `Solde du: ${formatMad(owed)}`,
  ]);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="releve-${period}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
