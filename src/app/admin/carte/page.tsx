import { NetworkMap } from "@/components/network-map";

export default function AdminMapPage() {
  return (
    <>
      <p className="eyebrow">Réseau vivant</p>
      <h1>Carte</h1>
      <NetworkMap live />
    </>
  );
}
