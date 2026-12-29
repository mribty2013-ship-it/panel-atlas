"use client";

import { useState } from "react";
import type { LiveNode, LivePayload } from "@/lib/live";
import { useLive } from "@/components/use-live";

const MOROCCO =
  "M58.7 7.6 L61.4 10.4 L65.5 10 L70.1 11.4 L72 11.5 L73.6 15.7 L73.9 19.8 L75.4 26.8 L76.6 28.2 L75.8 30.7 L70 31.9 L68 34.3 L65.5 34.9 L65.3 39.8 L60.2 42.4 L58.5 45.7 L54.9 47.5 L50.5 48.5 L43.4 53.4 L43.5 61.2 L42.9 64.8 L40.2 65 L38.8 66.5 L36.8 66.5 L35.2 65.7 L31.5 66.4 L30.1 71.5 L28.7 72 L26.6 80.4 L20.5 87.5 L19.1 96.6 L17.3 99.6 L16.8 102 L6.9 102.5 L7 99.5 L8.7 97.7 L10.1 94.2 L9.8 92 L11.3 87.3 L13.8 83.1 L15.3 82 L16.4 78.2 L16.5 74.6 L18.1 70.5 L21 68.1 L23.8 61.4 L26.1 58.7 L30.2 58 L33.7 53.5 L35.9 51.7 L39.5 46.2 L38.4 37.9 L40.1 32.2 L40.7 28.7 L43.5 24.3 L47.9 21.2 L51.2 18.5 L54.1 11.7 L55.5 7.6 Z";

export function NetworkMap({
  initial,
  live,
  compact = false,
}: {
  initial?: LivePayload;
  live?: boolean;
  compact?: boolean;
}) {
  const pulled = useLive(Boolean(live));
  const data = pulled ?? initial ?? null;
  const [open, setOpen] = useState<LiveNode | null>(null);

  const nodes = data?.nodes ?? [];
  const morocco = nodes.filter((node) => node.x < 86);
  const abroad = nodes.filter((node) => node.x >= 86);
  const cityLabels = new Map<string, LiveNode>();
  for (const node of nodes) {
    const key = node.city.trim().toLowerCase();
    if (node.x < 84 && !cityLabels.has(key)) cityLabels.set(key, node);
  }
  const labelAt = new Map<string, { x: number; y: number; anchor: "start" | "end" | "middle" }>();
  const placed: { x: number; y: number; w: number }[] = [];
  for (const node of cityLabels.values()) {
    const width = Math.max(8, node.city.length * 1.35);
    const tries = [
      { x: node.x + 2.6, y: node.y + 0.8, anchor: "start" as const },
      { x: node.x - 2.6, y: node.y + 0.8, anchor: "end" as const },
      { x: node.x + 2.6, y: node.y - 2.4, anchor: "start" as const },
      { x: node.x - 2.6, y: node.y - 2.4, anchor: "end" as const },
      { x: node.x + 2.6, y: node.y + 3.4, anchor: "start" as const },
      { x: node.x - 2.6, y: node.y + 3.4, anchor: "end" as const },
      { x: node.x, y: node.y - 3.2, anchor: "middle" as const },
      { x: node.x, y: node.y + 4.2, anchor: "middle" as const },
    ];
    const choice =
      tries.find((item) => {
        const left = item.anchor === "end" ? item.x - width : item.anchor === "middle" ? item.x - width / 2 : item.x;
        const clearOfText = placed.every((other) => Math.abs(other.y - item.y) > 2.8 || left > other.x + other.w + 0.4 || left + width < other.x - 0.4);
        const clearOfDots = nodes.every((other) => {
          if (other.id === node.id) return true;
          const nearX = other.x > left - 1.6 && other.x < left + width + 1.6;
          const nearY = Math.abs(other.y - item.y) < 2.2;
          return !(nearX && nearY);
        });
        return left > 1 && left + width < 84 && clearOfText && clearOfDots;
      }) ?? tries[0];
    const left = choice.anchor === "end" ? choice.x - width : choice.anchor === "middle" ? choice.x - width / 2 : choice.x;
    placed.push({ x: left, y: choice.y, w: width });
    labelAt.set(node.id, choice);
  }

  return (
    <div className={compact ? "map-shell compact" : "map-shell"}>
      {!data ? <div className="skeleton" /> : null}
      {live && !data ? <p className="muted">Chargement de la carte…</p> : null}
      <svg viewBox="0 0 100 112" className="map-svg" role="img" aria-label="Carte du réseau au Maroc et à l'étranger">
        <defs>
          <linearGradient id="sea" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#07141c" />
            <stop offset="1" stopColor="#102433" />
          </linearGradient>
          <linearGradient id="land" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1b4a46" />
            <stop offset="1" stopColor="#123044" />
          </linearGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="1.1" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect width="100" height="112" rx="4" fill="url(#sea)" />
        <path d={MOROCCO} fill="url(#land)" stroke="#5cf0c8" strokeWidth="0.45" />
        <text x="8" y="108" className="map-caption">Maroc</text>
        <rect x="84.2" y="6" width="14.2" height="36" rx="2" fill="rgba(255,255,255,0.04)" stroke="rgba(122,167,255,0.35)" strokeWidth="0.3" />
        <text x="85.2" y="10" className="map-caption">Ailleurs</text>
        {morocco.map((node) => {
          const parent = nodes.find((item) => item.id === node.parentId);
          if (!parent || parent.x >= 86) return null;
          return (
            <line
              key={`flow-${node.id}`}
              className="flow"
              x1={parent.x}
              y1={parent.y}
              x2={node.x}
              y2={node.y}
            />
          );
        })}
        {nodes.map((node) => (
          <g
            key={node.id}
            className="node"
            onClick={() => setOpen(node)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") setOpen(node);
            }}
            tabIndex={0}
            role="button"
            style={{ cursor: "pointer" }}
          >
            <circle className={node.alert ? "pulse bad" : "pulse"} cx={node.x} cy={node.y} r={node.level === "mini" ? 1.4 : 2} />
            <circle cx={node.x} cy={node.y} r={node.level === "mini" ? 1 : 1.5} fill={node.alert ? "#ff4d6d" : "#7cf7d8"} filter="url(#glow)" />
          </g>
        ))}
        {[...labelAt.entries()].map(([id, label]) => {
          const node = nodes.find((item) => item.id === id);
          if (!node) return null;
          return (
            <text key={`label-${id}`} x={label.x} y={label.y} textAnchor={label.anchor} className="map-label">
              {node.city}
            </text>
          );
        })}
        {abroad.length === 0 ? <text x="85.4" y="24" className="map-caption">—</text> : null}
      </svg>
      {data?.alerts?.length ? (
        <p className="map-alert">{data.alerts[0].channel} · {data.alerts[0].city}</p>
      ) : null}
      {open ? (
        <a className="map-card" href={open.href}>
          <b>{open.name}</b>
          <span>{open.city} · {open.sales} ventes · {open.active} actives</span>
          {open.alert ? <em>{open.alert}</em> : null}
          <span>Ouvrir le réseau</span>
        </a>
      ) : (
        <p className="muted">Touchez une ville pour ouvrir l&apos;arbre.</p>
      )}
    </div>
  );
}
