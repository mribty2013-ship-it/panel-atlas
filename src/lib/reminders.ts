import { sql } from "./db";

const TEMPLATES: Record<string, string> = {
  renew_fr: "Bonjour {name}, votre abonnement expire le {date}. Répondez pour renouveler.",
  renew_darija: "Salam {name}, l'abonnement dyalek ghadi ysali nhar {date}. Jawb bach tjadded.",
  renew_ar: "مرحبا {name}، اشتراكك ينتهي يوم {date}. أجب لتجديده.",
  pay_fr: "Bonjour {name}, le solde de {amount} DH est à régler avant le {date}.",
  pay_darija: "Salam {name}, khusus tkhalles {amount} DH 9bel {date}.",
  pay_ar: "مرحبا {name}، يجب أداء {amount} درهم قبل {date}.",
};

export function renderTemplate(key: string, vars: Record<string, string>): string {
  let text = TEMPLATES[key] ?? TEMPLATES.renew_fr;
  for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, value);
  return text;
}

export async function queueRenewalReminders(tenantId: string): Promise<number> {
  const rows = await sql<{ customer_name: string; customer_phone: string | null; expires_at: string }>(
    `select customer_name, customer_phone, expires_at::text
     from subscriptions
     where tenant_id = $1 and status = 'active'
       and expires_at >= now() and expires_at < now() + interval '7 days'
       and customer_phone is not null
     limit 30`,
    [tenantId],
  );
  let queued = 0;
  for (const row of rows) {
    const body = renderTemplate("renew_darija", { name: row.customer_name, date: row.expires_at.slice(0, 10) });
    await sql(
      `insert into reminder_jobs (tenant_id, channel, recipient, template, body, status)
       values ($1, 'whatsapp', $2, 'renew_darija', $3, 'queued')`,
      [tenantId, row.customer_phone, body],
    );
    queued += 1;
  }
  return queued;
}

export async function flushReminders(tenantId: string | null = null): Promise<number> {
  const jobs = await sql<{ id: string; channel: string; recipient: string; body: string }>(
    `select id, channel, recipient, body from reminder_jobs
     where status = 'queued' and ($1::uuid is null or tenant_id = $1)
     order by created_at limit 20`,
    [tenantId],
  );
  let done = 0;
  for (const job of jobs) {
    const sent = await deliver(job.channel, job.recipient, job.body);
    await sql("update reminder_jobs set status = $1, detail = $2, sent_at = now() where id = $3", [
      sent.status,
      sent.detail,
      job.id,
    ]);
    done += 1;
  }
  return done;
}

async function deliver(channel: string, recipient: string, body: string): Promise<{ status: string; detail: string }> {
  if (channel === "telegram" && process.env.TELEGRAM_BOT_TOKEN) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: recipient, text: body }),
        signal: AbortSignal.timeout(8000),
      });
      return response.ok ? { status: "sent", detail: "telegram" } : { status: "failed", detail: `telegram ${response.status}` };
    } catch (error) {
      return { status: "failed", detail: error instanceof Error ? error.message : "telegram" };
    }
  }
  if (channel === "whatsapp" && process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID) {
    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: recipient.replace(/\D/g, ""),
          type: "text",
          text: { body },
        }),
        signal: AbortSignal.timeout(8000),
      });
      return response.ok ? { status: "sent", detail: "whatsapp" } : { status: "failed", detail: `whatsapp ${response.status}` };
    } catch (error) {
      return { status: "failed", detail: error instanceof Error ? error.message : "whatsapp" };
    }
  }
  return { status: "sample", detail: "Aucun fournisseur configuré, message journalisé seulement." };
}
