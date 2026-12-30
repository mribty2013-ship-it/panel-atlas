import { sql } from "@/lib/db";

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const params = await searchParams;
  const pending = (
    await sql<{ must_setup: boolean }>("select must_setup from users where is_platform = true and login = 'atlas'")
  )[0];
  return (
    <div className="login-page">
      <div className="card login-card">
        <h1>Première connexion</h1>
        {params.ok ? <p className="done">Mot de passe enregistré. Connectez-vous avec l&apos;identifiant atlas.</p> : null}
        {params.error ? <p className="error">Jeton ou mot de passe refusé.</p> : null}
        {!pending?.must_setup ? (
          <p className="muted">La configuration initiale est déjà faite. <a href="/connexion">Connexion</a></p>
        ) : (
          <>
            <p className="muted">Collez le jeton à usage unique copié depuis Apps, App Secrets, puis choisissez le mot de passe du super-admin.</p>
            <form action="/api/setup" method="post">
              <label className="field">Jeton<input name="token" type="password" autoComplete="off" required /></label>
              <label className="field">Nouveau mot de passe<input name="password" type="password" minLength={10} required /></label>
              <button className="btn" type="submit">Enregistrer</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
