"use client";

import { useEffect, useState } from "react";
import { useLive } from "@/components/use-live";

function useCount(target: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

export function LivePulse({ live = true }: { live?: boolean }) {
  const data = useLive(live);

  const money = useCount(data?.moneyMonth ?? 0);
  const max = Math.max(1, ...(data?.series.map((point) => point.value) ?? [1]));
  const path = (data?.series ?? [])
    .map((point, index, all) => {
      const x = all.length <= 1 ? 0 : (index / (all.length - 1)) * 100;
      const y = 36 - (point.value / max) * 30;
      return `${index === 0 ? "M" : "L"}${x} ${y}`;
    })
    .join(" ");
  const ticks = data?.ticker ?? [];
  const loop = ticks.length ? [...ticks, ...ticks] : [];

  return (
    <section className="pulse-board">
      <div className="money">
        <span>Mois en cours</span>
        <b>{data ? `${money.toLocaleString("fr-MA", { maximumFractionDigits: 0 })} DH` : "—"}</b>
        <small>{data ? `${data.salesMonth.toLocaleString("fr-MA")} ventes` : "Chargement"}</small>
      </div>
      {!data ? <div className="skeleton" /> : null}
      <div className="ticker" aria-live="polite">
        <div className="ticker-track">
          {loop.map((item, index) => (
            <p key={`${item.text}-${index}`} className={`tick ${item.kind}`}>{item.text}</p>
          ))}
        </div>
      </div>
      <svg viewBox="0 0 100 40" className="spark" aria-hidden="true">
        <path d={path || "M0 30 L100 30"} />
      </svg>
    </section>
  );
}
