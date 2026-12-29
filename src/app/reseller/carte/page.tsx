import { NetworkMap } from "@/components/network-map";

export default function ResellerMapPage() {
  return (
    <>
      <p className="eyebrow">Votre réseau</p>
      <h1>Carte</h1>
      <NetworkMap live />
    </>
  );
}
