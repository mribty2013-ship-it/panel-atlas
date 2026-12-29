import { createHmac, timingSafeEqual } from "node:crypto";
import { withTransaction } from "./db";
import { renewSale } from "./sales";
import { audit } from "./audit";

export function demoPaymentsEnabled(): boolean {
  return process.env.PANEL_DEMO_PAYMENTS === "1";
}

export function paymentMode(): { mock: boolean; cmi: boolean; usdt: string | null } {
  return {
    mock: demoPaymentsEnabled(),
    cmi: Boolean(process.env.CMI_MERCHANT_ID && process.env.CMI_STORE_KEY),
    usdt: process.env.USDT_WALLET?.trim() || null,
  };
}

export function resolvePaymentMethod(raw: string): "transfer" | "usdt" | "cmi" | "mock" | null {
  if (raw === "transfer" || raw === "usdt") return raw;
  if (raw === "cmi" && paymentMode().cmi) return "cmi";
  if (raw === "mock" && demoPaymentsEnabled()) return "mock";
  return null;
}

export function verifyPaymentSignature(rawBody: string, signature: string): boolean {
  const key = process.env.CMI_STORE_KEY?.trim() ?? "";
  if (!key || !signature) return false;
  const expected = createHmac("sha256", key).update(rawBody).digest("hex");
  const left = Buffer.from(expected);
  const right = Buffer.from(signature.trim().toLowerCase());
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function confirmOrder(orderId: string, actorUserId: string | null): Promise<void> {
  const claimed = await withTransaction(async (q) => {
    const rows = await q<{
      id: string;
      kind: string;
      reseller_id: string | null;
      credits: number | null;
      subscription_id: string | null;
      plan_id: string | null;
    }>(
      `update payment_orders set status = 'paid', confirmed_at = now()
       where id = $1 and status = 'pending'
       returning id, kind, reseller_id, credits, subscription_id, plan_id`,
      [orderId],
    );
    const order = rows[0];
    if (!order) return null;
    if (order.kind === "credits" && order.reseller_id && order.credits) {
      await q("update resellers set credit_balance = credit_balance + $1 where id = $2", [order.credits, order.reseller_id]);
      await q(
        `insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, 'Achat de crédits', $3)`,
        [order.reseller_id, order.credits, actorUserId],
      );
    }
    return order;
  });
  if (!claimed) return;
  if (claimed.kind === "renew" && claimed.subscription_id && claimed.plan_id) {
    await renewSale({
      subscriptionId: claimed.subscription_id,
      planId: claimed.plan_id,
      actorUserId: actorUserId ?? undefined,
    });
  }
  await audit(actorUserId, "payment_order", "Paiement confirmé", "payment_order", orderId);
}
