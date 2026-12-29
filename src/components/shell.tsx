import Link from "next/link";
import { connectorStatus } from "@/lib/connectors";
import type { Dict } from "@/lib/i18n";
import type { SessionUser } from "@/lib/auth";

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    command: "M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v5A2.5 2.5 0 0 1 16.5 15H11l-4 3.2V15H7.5A2.5 2.5 0 0 1 5 12.5z",
    map: "M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10zm0-8.2a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z",
    pulse: "M3 12h3.2l1.6-4.5 2.8 9 2.2-6.2L14.2 12H21",
    people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.5.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3.5 19c.4-3 2.6-4.8 5.5-4.8S14.1 16 14.5 19M14 18.2c.5-2 2-3.2 4-3.2 1.7 0 3.1.9 3.7 2.4",
    more: "M6 12h.01M12 12h.01M18 12h.01",
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? paths.more} />
    </svg>
  );
}

function iconFor(href: string): string {
  if (href.endsWith("/carte")) return "map";
  if (href.endsWith("/pulse")) return "pulse";
  if (href.includes("clients") || href.includes("resellers")) return "people";
  if (href.endsWith("/plus") || href.includes("plateforme") || href === "/client") return "more";
  return "command";
}

export async function Shell({
  user,
  t,
  nav,
  children,
}: {
  user: SessionUser;
  t: Dict;
  nav: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  const status = await connectorStatus(user.tenantId);
  return (
    <div className="shell">
      <header className="top">
        <div>
          <div className="brand">AT<span>LAS</span></div>
          <div className="muted">{user.name}</div>
        </div>
        <div className="row">
          <form action="/api/theme" method="post">
            <button className="btn secondary" type="submit">{t.theme}</button>
          </form>
          <form action="/api/locale" method="post">
            <button className="btn secondary" type="submit">{t.language}</button>
          </form>
          <form action="/api/logout" method="post">
            <button className="btn secondary" type="submit">{t.logout}</button>
          </form>
        </div>
      </header>
      <main className="wrap">
        {status.sample ? <div className="banner">{t.sample}</div> : null}
        {children}
      </main>
      <nav className="bottom">
        {nav.map((item) => (
          <Link key={item.href} href={item.href}>
            <Icon name={iconFor(item.href)} />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card stat">
      <div className="muted">{label}</div>
      <b>{value}</b>
    </div>
  );
}

export function Bars({ points }: { points: { label: string; value: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <div className="bars" style={{ marginBottom: 28 }}>
      {points.map((point) => (
        <div key={point.label} className="bar" style={{ height: `${Math.max(8, (point.value / max) * 100)}%` }} title={`${point.label}: ${point.value}`}>
          <span>{point.label.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}
