import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { NetworkMap } from "@/components/network-map";
import { landingSnapshot } from "@/lib/live";

export default async function LandingPage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role, user.isPlatform));
  const { t, locale } = await getDict();
  const plans = await sql<{ code: string; name_fr: string; name_ar: string; line_limit: number; price_mad: string; trial_days: number }>(
    "select code, name_fr, name_ar, line_limit, price_mad::text, trial_days from saas_plans order by price_mad::numeric, line_limit",
  ).catch(() => []);
  return (
    <div className="landing">
      <header className="landing-top">
        <b className="brand">AT<span>LAS</span></b>
        <div className="row">
          <form action="/api/locale" method="post"><button className="btn secondary" type="submit">{t.language}</button></form>
          <Link className="btn" href="/connexion">{t.login}</Link>
        </div>
      </header>
      <section className="hero">
        <div>
          <p className="eyebrow">{locale === "ar" ? "شبكة حية" : "Le réseau, en direct"}</p>
          <h1>{locale === "ar" ? "اسأل. الخريطة تجيب." : "Parlez. La carte répond."}</h1>
          <p className="lead">
            {locale === "ar"
              ? "لوحة للمالك والموزعين، بأوامر صوتية وخريطة المغرب وتنبيهات مباشرة."
              : "Un panneau pour le propriétaire et ses vendeurs: commande vocale, carte du Maroc, alertes en direct."}
          </p>
          <div className="row">
            <a className="btn" href="https://wa.me/212600000000?text=Bonjour%2C%20je%20veux%20Panel%20Atlas">WhatsApp</a>
            <Link className="btn secondary" href="/connexion">{t.login}</Link>
          </div>
        </div>
        <NetworkMap initial={landingSnapshot()} />
      </section>
      <section className="grid features">
        {[
          ["Commande", "Darija, français ou arabe. Une carte, puis une confirmation."],
          ["Carte", "Chaque ville du réseau s'allume avec ses ventes et ses alertes."],
          ["Pulse", "Ventes, renouvellements, paiements et coupures défilent en direct."],
          ["Téléphone", "Cartes à glisser, récap du matin, navigation en bas."],
        ].map(([title, text]) => (
          <article className="card" key={title}><h2>{title}</h2><p className="muted">{text}</p></article>
        ))}
      </section>
      <section>
        <h2>{locale === "ar" ? "الأسعار" : "Tarifs"}</h2>
        <div className="grid features">
          {plans.map((plan) => (
            <article className="card" key={plan.code}>
              <h2>{locale === "ar" ? plan.name_ar : plan.name_fr}</h2>
              <p>{plan.line_limit.toLocaleString("fr-FR")} lignes</p>
              <p><b>{Number(plan.price_mad).toFixed(0)} DH</b> / mois</p>
              {plan.trial_days ? <p className="muted">{plan.trial_days} jours d&apos;essai</p> : null}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
