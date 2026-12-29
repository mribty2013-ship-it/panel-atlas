import { sql } from "./db";
import { collectionRows } from "./collections";
import { followCounts } from "./followup";
import { answerQuestion } from "./assistant";

export type CommandCard = { title: string; value: string; hint?: string; href?: string };
export type CommandResult = {
  answer: string;
  cards: CommandCard[];
  actionId: string | null;
  actionLabel: string | null;
};

function fold(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

async function scopedLines(input: { role: string; tenantId: string | null; resellerId: string | null }, name: string) {
  if (input.role === "admin" && input.tenantId) {
    return sql<{ id: string; customer_name: string; line_username: string; status: string; phone: string | null }>(
      `select s.id, s.customer_name, coalesce(s.device_mac, s.line_username) as line_username, s.status, s.customer_phone as phone
       from subscriptions s
       where s.tenant_id = $1 and (s.customer_name ilike '%' || $2 || '%' or s.line_username ilike '%' || $2 || '%' or coalesce(s.device_mac, '') ilike '%' || $2 || '%')
       order by s.customer_name limit 5`,
      [input.tenantId, name],
    );
  }
  if (input.role === "reseller" && input.resellerId) {
    return sql<{ id: string; customer_name: string; line_username: string; status: string; phone: string | null }>(
      `select s.id, s.customer_name, coalesce(s.device_mac, s.line_username) as line_username, s.status, s.customer_phone as phone
       from subscriptions s
       join resellers r on r.id = s.reseller_id
       where (s.reseller_id = $1 or r.parent_reseller_id = $1)
         and (s.customer_name ilike '%' || $2 || '%' or s.line_username ilike '%' || $2 || '%' or coalesce(s.device_mac, '') ilike '%' || $2 || '%')
       order by s.customer_name limit 5`,
      [input.resellerId, name],
    );
  }
  return [];
}

function customerName(question: string): string | null {
  const folded = fold(question);
  const match = folded.match(/(?:\bl\b|\bpour\b|\bdyal\b|\bde\b)\s+([a-z][a-z\s]{1,40})$/i);
  if (match?.[1]) return match[1].trim();
  const known = folded.match(/\b(karim|client|casa|nord)\b/);
  return known?.[1] ?? null;
}

async function remember(userId: string, tenantId: string | null, kind: string, payload: unknown): Promise<string> {
  const row = (
    await sql<{ id: string }>(
      `insert into command_actions (user_id, tenant_id, kind, payload) values ($1, $2, $3, $4::jsonb) returning id`,
      [userId, tenantId, kind, JSON.stringify(payload)],
    )
  )[0];
  return row.id;
}

export async function runCommand(input: {
  userId: string;
  question: string;
  role: string;
  tenantId: string | null;
  resellerId: string | null;
}): Promise<CommandResult> {
  const q = fold(input.question);
  const wantsActivate = q.includes("activ") || q.includes("appareil") || q.includes("mac");
  const wantsRenew = /\b(jdd|renew|renouv|جدد)\b/.test(q) || q.includes("jdd");
  const wantsSuspend = /\b(suspend|bloqu|wa9ef|وقف)\b/.test(q);
  const wantsUnpaid = q.includes("khall") || q.includes("impay") || q.includes("ما خلص") || q.includes("chkoun ma");
  const wantsAlert = q.includes("bein") || q.includes("chaine") || q.includes("alerte") || q.includes("coup");

  if (wantsActivate && !wantsRenew && !wantsSuspend && input.role === "reseller") {
    return {
      answer: "Pour créer un client, activez l'appareil IA Player : MAC, clé, puis formule.",
      cards: [{ title: "Activer un appareil", value: "MAC + clé", hint: "Les crédits sont déduits à l'activation", href: "/reseller/appareils" }],
      actionId: null,
      actionLabel: null,
    };
  }

  if (wantsUnpaid && (input.role === "admin" || input.role === "reseller")) {
    const rows = await collectionRows({
      parentId: input.role === "reseller" ? input.resellerId : null,
      tenantId: input.tenantId,
    });
    const unpaid = rows.filter((row) => row.status !== "paid");
    return {
      answer: unpaid.length ? "Voici qui n'a pas réglé ce mois." : "Tout le monde a réglé ce mois.",
      cards: unpaid.slice(0, 6).map((row) => ({
        title: row.name,
        value: `${row.remaining.toFixed(0)} DH`,
        hint: row.status === "late" ? "En retard" : "À payer",
        href: input.role === "admin" ? "/admin/payments" : "/reseller/paiements",
      })),
      actionId: null,
      actionLabel: null,
    };
  }

  if (wantsAlert) {
    const channels = input.tenantId
      ? await sql<{ name: string; status: string; detail: string }>(
          "select name, status, detail from channels where tenant_id = $1 and status <> 'up' order by name",
          [input.tenantId],
        )
      : [];
    return {
      answer: channels.length ? "Des chaînes demandent une attention." : "Aucune chaîne coupée pour le moment.",
      cards: channels.map((row) => ({
        title: row.name,
        value: row.status === "down" ? "Coupée" : "Instable",
        hint: row.detail,
        href: input.role === "admin" ? "/admin/chaines" : "/reseller/sante",
      })),
      actionId: null,
      actionLabel: null,
    };
  }

  if ((wantsRenew || wantsSuspend) && (input.role === "admin" || input.role === "reseller")) {
    const name = customerName(input.question) ?? input.question.split(/\s+/).slice(-1)[0] ?? "";
    const lines = name.length >= 2 ? await scopedLines(input, name) : [];
    if (lines.length === 1) {
      const line = lines[0];
      const kind = wantsSuspend ? "suspend" : "renew";
      const actionId = await remember(input.userId, input.tenantId, kind, { subscriptionId: line.id });
      return {
        answer:
          kind === "renew"
            ? `Je peux renouveler l'appareil de ${line.customer_name} pour 1 mois. Confirmez pour débiter le crédit.`
            : `Je peux suspendre l'appareil de ${line.customer_name}. Confirmez pour l'appliquer.`,
        cards: [
          { title: line.customer_name, value: line.line_username, hint: line.status },
          { title: "Téléphone", value: line.phone ?? "—", hint: "WhatsApp depuis la fiche client" },
        ],
        actionId,
        actionLabel: kind === "renew" ? "Confirmer le renouvellement" : "Confirmer la suspension",
      };
    }
    if (lines.length > 1) {
      return {
        answer: "Plusieurs appareils correspondent. Précisez le nom.",
        cards: lines.map((line) => ({ title: line.customer_name, value: line.line_username, hint: line.status })),
        actionId: null,
        actionLabel: null,
      };
    }
  }

  if (q.includes("expir") || q.includes("ysali")) {
    let kind: "admin" | "grossiste" | "mini" = "admin";
    if (input.role === "reseller" && input.resellerId) {
      const parent = (
        await sql<{ parent_reseller_id: string | null }>("select parent_reseller_id from resellers where id = $1", [input.resellerId])
      )[0]?.parent_reseller_id;
      kind = parent ? "mini" : "grossiste";
    }
    const follow = await followCounts(kind, input.resellerId, input.tenantId);
    return {
      answer: `${follow.soon} appareil(s) expirent sous ${follow.days} jours.`,
      cards: [
        { title: "Bientôt", value: String(follow.soon), href: input.role === "admin" ? "/admin/relances" : "/reseller/relances" },
        { title: "Expirées", value: String(follow.expired) },
        { title: "Actives", value: String(follow.active) },
      ],
      actionId: null,
      actionLabel: null,
    };
  }

  const fallback = await answerQuestion({
    question: input.question,
    tenantId: input.tenantId,
    resellerId: input.resellerId,
    role: input.role,
  });
  return { answer: fallback.answer, cards: [], actionId: null, actionLabel: null };
}
