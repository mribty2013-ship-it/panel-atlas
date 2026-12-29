import { getDict } from "@/lib/i18n";
import { CommandDeck } from "@/components/command-deck";
import { NetworkMap } from "@/components/network-map";
import { LivePulse } from "@/components/live-pulse";
import Link from "next/link";

export default async function AdminHome() {
  const { locale } = await getDict();
  return (
    <div className="home-split">
      <CommandDeck locale={locale} />
      <div className="grid">
        <NetworkMap live />
        <LivePulse />
        <Link className="muted" href="/admin/chiffres">Chiffres détaillés</Link>
      </div>
    </div>
  );
}
