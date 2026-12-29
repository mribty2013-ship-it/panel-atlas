"use client";

import { useRef, useState } from "react";

export function SwipeCard({
  children,
  subscriptionId,
  whatsapp,
}: {
  children: React.ReactNode;
  subscriptionId: string;
  whatsapp?: string | null;
}) {
  const start = useRef(0);
  const dxRef = useRef(0);
  const [dx, setDx] = useState(0);

  async function renew() {
    const body = new FormData();
    body.set("one", subscriptionId);
    await fetch("/api/reseller/lines", { method: "POST", body });
    if (navigator.vibrate) navigator.vibrate(14);
    window.location.reload();
  }

  async function suspend() {
    const body = new FormData();
    body.set("subscriptionId", `${subscriptionId}:suspended`);
    await fetch("/api/reseller/line-status", { method: "POST", body });
    if (navigator.vibrate) navigator.vibrate(14);
    window.location.reload();
  }

  function finish() {
    const value = dxRef.current;
    dxRef.current = 0;
    if (value > 72) void renew();
    else if (value < -72 && whatsapp) window.location.href = whatsapp;
    setDx(0);
  }

  return (
    <article
      className="swipe"
      style={{ transform: `translateX(${dx}px)` }}
      onPointerDown={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("input, button, a, select, textarea, label")) return;
        start.current = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const next = Math.max(-120, Math.min(120, event.clientX - start.current));
        dxRef.current = next;
        setDx(next);
      }}
      onPointerUp={finish}
      onPointerCancel={() => setDx(0)}
    >
      <div className="swipe-back">
        <span>Renouveler</span>
        <span>WhatsApp</span>
      </div>
      <div className="swipe-front">
        {children}
        <div className="row">
          <button className="btn secondary" type="button" onClick={() => void renew()}>Renouveler</button>
          {whatsapp ? <a className="btn secondary" href={whatsapp}>WhatsApp</a> : null}
          <button className="btn secondary" type="button" onClick={() => void suspend()}>Suspendre</button>
        </div>
      </div>
    </article>
  );
}
