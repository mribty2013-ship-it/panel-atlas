import { LivePulse } from "@/components/live-pulse";

export default function AdminPulsePage() {
  return (
    <>
      <p className="eyebrow">En direct</p>
      <h1>Pulse</h1>
      <LivePulse />
    </>
  );
}
