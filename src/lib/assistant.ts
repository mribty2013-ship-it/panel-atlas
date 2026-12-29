import { sql } from "./db";
import { currentPeriod } from "./period";
import { collectionRows } from "./collections";
import { followCounts } from "./followup";

export async function answerQuestion(input: {
  question: string;
  tenantId: string | null;
  resellerId: string | null;
  role: string;
}): Promise<{ answer: string; provider: string }> {
  const facts = await factsFor(input);
  const key = process.env.LLM_API_KEY?.trim();
  const base = process.env.LLM_BASE_URL?.trim();
  const model = process.env.LLM_MODEL?.trim() || "gpt-4o-mini";
  if (key && base) {
    try {
      const response = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content:
                "Tu es l'assistant de Panel Atlas. Réponds en français, darija ou arabe selon la question. Utilise uniquement les faits fournis. N'invente pas de chiffres.",
            },
            { role: "user", content: `${input.question}\n\nFaits:\n${facts}` },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (response.ok) {
        const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { answer: text, provider: "llm" };
      }
    } catch {
      // Fall back to built-in answers.
    }
  }
  return { answer: builtinAnswer(input.question, facts), provider: "builtin" };
}

async function factsFor(input: { tenantId: string | null; resellerId: string | null; role: string }): Promise<string> {
  const period = currentPeriod();
  const follow = await followCounts(input.resellerId ? "grossiste" : "admin", input.resellerId, input.tenantId);
  const week = await sql<{ n: string }>(
    input.resellerId
      ? `select count(*)::text as n from subscriptions
         where (reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1))
           and status = 'active' and expires_at < now() + interval '7 days'`
      : `select count(*)::text as n from subscriptions
         where tenant_id = $1 and status = 'active' and expires_at < now() + interval '7 days'`,
    [input.resellerId ?? input.tenantId],
  );
  const rows = input.role === "admin" ? await collectionRows({ parentId: null, tenantId: input.tenantId }) : [];
  const unpaid = rows.filter((row) => row.status !== "paid").map((row) => `${row.name}: reste ${row.remaining.toFixed(0)} DH (${row.status})`);
  return [
    `Mois: ${period}`,
    `Lignes actives hors échéance proche: ${follow.active}`,
    `Expirent bientôt: ${follow.soon}`,
    `Expirées: ${follow.expired}`,
    `Expirent sous 7 jours: ${week[0]?.n ?? 0}`,
    unpaid.length ? `Impayés:\n${unpaid.join("\n")}` : "Aucun impayé grossiste listé.",
  ].join("\n");
}

function builtinAnswer(question: string, facts: string): string {
  const q = question.toLowerCase();
  if (q.includes("khall") || q.includes("impay") || q.includes("pay") || q.includes("خلص") || q.includes("ما خلص")) {
    const line = facts.split("Impayés:")[1] ?? facts;
    return `Voici qui n'a pas réglé ce mois:\n${line.trim()}`;
  }
  if (q.includes("expir") || q.includes("semaine") || q.includes("week") || q.includes("سيم")) {
    const line = facts.split("\n").find((item) => item.startsWith("Expirent sous 7 jours")) ?? "";
    return line || facts;
  }
  if (q.includes("actif") || q.includes("active") || q.includes("ligne")) {
    return facts;
  }
  return `Questions rapides: impayés du mois, lignes qui expirent cette semaine, lignes actives.\n\n${facts}`;
}
