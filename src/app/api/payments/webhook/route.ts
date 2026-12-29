import { confirmOrder, verifyPaymentSignature } from "@/lib/checkout";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const raw = await request.text();
  const signature = request.headers.get("x-panel-signature") ?? "";
  if (!verifyPaymentSignature(raw, signature)) return Response.json({ error: "signature" }, { status: 401 });
  let payload: { orderId?: string; status?: string };
  try {
    payload = JSON.parse(raw) as { orderId?: string; status?: string };
  } catch {
    return Response.json({ error: "payload" }, { status: 400 });
  }
  if (!payload.orderId || payload.status !== "paid") return Response.json({ error: "payload" }, { status: 400 });
  const order = (await sql<{ id: string; method: string }>("select id, method from payment_orders where id = $1", [payload.orderId]))[0];
  if (!order || order.method !== "cmi") return Response.json({ error: "order" }, { status: 404 });
  await confirmOrder(order.id, null);
  return Response.json({ ok: true });
}
