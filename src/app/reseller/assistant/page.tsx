import { getDict } from "@/lib/i18n";

export default async function ResellerAssistant({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  const { t } = await getDict();
  const answer = (await searchParams).a;
  return (
    <>
      <h1>{t.assistant}</h1>
      <form className="card" action="/api/assistant" method="post">
        <label className="field">Question<input name="question" required placeholder="Chkon ma khalles?" /></label>
        <button className="btn" type="submit">Demander</button>
      </form>
      {answer ? <div className="card" style={{ marginTop: 12, whiteSpace: "pre-wrap" }}>{answer}</div> : null}
    </>
  );
}
