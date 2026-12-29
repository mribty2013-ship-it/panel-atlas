import { getDict } from "@/lib/i18n";
import { getSessionUser } from "@/lib/auth";
import { answerQuestion } from "@/lib/assistant";

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string; a?: string }> }) {
  const { t } = await getDict();
  const params = await searchParams;
  const user = await getSessionUser();
  const asked = params.q
    ? (await answerQuestion({ question: params.q, tenantId: user?.tenantId ?? null, resellerId: null, role: "admin" })).answer
    : params.a;
  return (
    <>
      <h1>{t.assistant}</h1>
      <p className="muted">Questions en français, darija ou arabe, uniquement sur vos chiffres.</p>
      <div className="row">
        <a className="btn secondary" href="/admin/assistant?q=impayes">Impayés</a>
        <a className="btn secondary" href="/admin/assistant?q=expire">Expirent cette semaine</a>
        <a className="btn secondary" href="/admin/assistant?q=actifs">Lignes actives</a>
      </div>
      <form className="card" action="/api/assistant" method="post" style={{ marginTop: 12 }}>
        <label className="field">Question<input name="question" defaultValue={params.q ?? ""} required /></label>
        <button className="btn" type="submit">Demander</button>
      </form>
      {asked ? <div className="card" style={{ marginTop: 12, whiteSpace: "pre-wrap" }}>{asked}</div> : null}
    </>
  );
}
