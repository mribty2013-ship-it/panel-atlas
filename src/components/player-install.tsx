import { playerDownloads } from "@/lib/player-downloads";

export async function PlayerInstall() {
  const links = await playerDownloads();
  return (
    <div>
      <p>Installez IA Player, notez votre MAC.</p>
      <p className="muted">Ouvrez IA Player. L&apos;écran affiche un MAC et une clé. Envoyez le MAC à votre revendeur.</p>
      <ul>
        {links.map((link) => (
          <li key={link.platform}>
            <a href={link.href}>{link.label}</a>
            {link.version ? <span className="muted"> · {link.version}</span> : <span className="muted"> · voir les versions publiées</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
