import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { answerQuestion } from "@/lib/assistant";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const question = textField(await request.formData(), "question").slice(0, 400);
  const result = await answerQuestion({
    question,
    tenantId: user.tenantId,
    resellerId: user.resellerId,
    role: user.role,
  });
  await sql(
    "insert into assistant_logs (user_id, question, answer, provider) values ($1, $2, $3, $4)",
    [user.id, question, result.answer, result.provider],
  );
  const back = user.role === "admin" ? "/admin/assistant" : "/reseller/assistant";
  return redirectTo(`${back}?a=${encodeURIComponent(result.answer.slice(0, 800))}`);
}
