"use client";

import { useEffect, useState } from "react";
import type { LivePayload } from "@/lib/live";

let latest: LivePayload | null = null;
let pending: Promise<void> | null = null;
let timer: number | null = null;
const listeners = new Set<(data: LivePayload | null) => void>();

async function pull() {
  if (pending) return pending;
  pending = (async () => {
    const response = await fetch("/api/live", { cache: "no-store" });
    if (!response.ok) return;
    latest = (await response.json()) as LivePayload;
    for (const listener of listeners) listener(latest);
  })().finally(() => {
    pending = null;
  });
  return pending;
}

export function useLive(enabled: boolean): LivePayload | null {
  const [data, setData] = useState<LivePayload | null>(latest);
  useEffect(() => {
    if (!enabled) return;
    listeners.add(setData);
    void pull();
    if (timer == null) timer = window.setInterval(() => void pull(), 10000);
    return () => {
      listeners.delete(setData);
      if (listeners.size === 0 && timer != null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
  }, [enabled]);
  return enabled ? data : null;
}
