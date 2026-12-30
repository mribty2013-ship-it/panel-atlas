import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth";
import { getDict } from "@/lib/i18n";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role, user.isPlatform));
  const { t, locale } = await getDict();
  const params = await searchParams;
  return (
    <div className="login-page">
      <div className="card login-card">
        <div className="brand">AT<span>LAS</span></div>
        <p className="eyebrow">{locale === "ar" ? "دخول الشبكة" : "Entrer dans le réseau"}</p>
        <h1>{locale === "ar" ? "أطلس يستمع." : "Atlas écoute."}</h1>
        <p className="muted">{t.tagline}</p>
        {params.error ? <p className="error">{t.badLogin}</p> : null}
        <form action="/api/login" method="post">
          <label className="field">{t.loginId}<input name="login" autoComplete="username" required /></label>
          <label className="field">{t.password}<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="btn" type="submit">{t.enter}</button>
        </form>
        <p><Link href="/setup">Première connexion super-admin</Link></p>
        <p><Link href="/">{t.backHome}</Link></p>
      </div>
    </div>
  );
}
