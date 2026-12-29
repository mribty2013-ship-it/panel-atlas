import { getDict } from "@/lib/i18n";

export default async function TotpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { t } = await getDict();
  const error = (await searchParams).error;
  return (
    <div className="login-page">
      <div className="card login-card">
        <h1>{t.totp}</h1>
        {error ? <p className="error">{t.badLogin}</p> : null}
        <form action="/api/login/2fa" method="post">
          <label className="field">
            {t.totp}
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required />
          </label>
          <button className="btn" type="submit">{t.enter}</button>
        </form>
      </div>
    </div>
  );
}
