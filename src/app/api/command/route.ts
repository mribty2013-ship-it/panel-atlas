import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { runCommand } from "@/lib/command";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "reseller") || user.isPlatform) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { question?: string } | null;
  const question = (body?.question ?? "").trim().slice(0, 240);
  if (!question) return Response.json({ error: "question" }, { status: 400 });
  const result = await runCommand({
    userId: user.id,
    question,
    role: user.role,
    tenantId: user.tenantId,
    resellerId: user.resellerId,
  });
  await sql(
    "insert into assistant_logs (user_id, question, answer, provider) values ($1, $2, $3, 'command')",
    [user.id, question, result.answer],
  );
  return Response.json(result);
}
