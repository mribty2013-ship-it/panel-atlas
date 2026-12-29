"use client";

import { useEffect, useState } from "react";

export function ShareLink({ path, label, whatsapp }: { path: string; label: string; whatsapp: string }) {
  const [href, setHref] = useState(path);
  useEffect(() => {
    setHref(`${window.location.origin}${path}`);
  }, [path]);
  return (
    <div className="row">
      <code>{href}</code>
      <button className="btn secondary" type="button" onClick={() => navigator.clipboard.writeText(href)}>
        {label}
      </button>
      <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(href)}`} target="_blank" rel="noreferrer">
        {whatsapp}
      </a>
    </div>
  );
}
