import { readTenantSetting } from "./tenant-settings";

export type CatalogItem = {
  id: string;
  name: string;
  category: string;
  streamUrl: string;
  kind: "live" | "vod" | "series";
};

export type Catalog = {
  live: CatalogItem[];
  vod: CatalogItem[];
  series: CatalogItem[];
  epg: { channel: string; title: string; start: string; end: string }[];
};

function mockCatalog(origin: string): Catalog {
  const stream = `${origin}/api/v1/device/media/sample`;
  const liveNames = [
    ["Maroc", "Al Aoula"],
    ["Maroc", "2M"],
    ["Maroc", "Arryadia"],
    ["Sport", "Atlas Sport 1"],
    ["Sport", "Atlas Sport 2"],
    ["Info", "Atlas Info"],
  ];
  return {
    live: liveNames.map(([category, name], index) => ({
      id: `live-${index + 1}`,
      name,
      category,
      streamUrl: stream,
      kind: "live" as const,
    })),
    vod: [
      { id: "vod-1", name: "Documentaire Atlas", category: "Films", streamUrl: stream, kind: "vod" },
      { id: "vod-2", name: "Concert Casablanca", category: "Musique", streamUrl: stream, kind: "vod" },
    ],
    series: [{ id: "series-1", name: "Série Atlas · Épisode 1", category: "Séries", streamUrl: stream, kind: "series" }],
    epg: liveNames.map(([, name]) => ({
      channel: name,
      title: "En direct",
      start: new Date().toISOString(),
      end: new Date(Date.now() + 3600_000).toISOString(),
    })),
  };
}

async function xtreamGet(panelUrl: string, params: Record<string, string>): Promise<unknown> {
  const url = new URL(panelUrl);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("catalogue");
  return response.json();
}

function sameOwner(origin: string, streamUrl: string): boolean {
  try {
    return new URL(streamUrl).origin === origin;
  } catch {
    return false;
  }
}

export async function loadCatalog(input: {
  tenantId: string | null;
  requestOrigin: string;
  username: string;
  password: string;
}): Promise<Catalog> {
  const adapter = input.tenantId ? (await readTenantSetting(input.tenantId, "adapter")) || "mock" : "mock";
  if (adapter !== "xtream" || !input.tenantId) return mockCatalog(input.requestOrigin);
  const panelUrl = await readTenantSetting(input.tenantId, "panel_url");
  let origin = "";
  try {
    origin = new URL(panelUrl).origin;
  } catch {
    return mockCatalog(input.requestOrigin);
  }
  const base = panelUrl.includes("player_api.php") ? panelUrl : `${origin}/player_api.php`;
  try {
    const [liveRaw, vodRaw, seriesRaw] = await Promise.all([
      xtreamGet(base, { username: input.username, password: input.password, action: "get_live_streams" }),
      xtreamGet(base, { username: input.username, password: input.password, action: "get_vod_streams" }),
      xtreamGet(base, { username: input.username, password: input.password, action: "get_series" }),
    ]);
    const live = Array.isArray(liveRaw) ? liveRaw : [];
    const vod = Array.isArray(vodRaw) ? vodRaw : [];
    const series = Array.isArray(seriesRaw) ? seriesRaw : [];
    const catalog: Catalog = {
      live: live.slice(0, 400).map((item: { stream_id?: number; name?: string; category_name?: string }) => {
        const streamUrl = `${origin}/live/${encodeURIComponent(input.username)}/${encodeURIComponent(input.password)}/${item.stream_id}.m3u8`;
        return {
          id: String(item.stream_id ?? ""),
          name: String(item.name ?? "Chaîne"),
          category: String(item.category_name ?? "Direct"),
          streamUrl,
          kind: "live" as const,
        };
      }).filter((item) => sameOwner(origin, item.streamUrl)),
      vod: vod.slice(0, 200).map((item: { stream_id?: number; name?: string; category_name?: string; container_extension?: string }) => {
        const ext = item.container_extension || "mp4";
        const streamUrl = `${origin}/movie/${encodeURIComponent(input.username)}/${encodeURIComponent(input.password)}/${item.stream_id}.${ext}`;
        return {
          id: String(item.stream_id ?? ""),
          name: String(item.name ?? "Film"),
          category: String(item.category_name ?? "Films"),
          streamUrl,
          kind: "vod" as const,
        };
      }).filter((item) => sameOwner(origin, item.streamUrl)),
      series: series.slice(0, 200).map((item: { series_id?: number; name?: string; category_name?: string }) => ({
        id: String(item.series_id ?? ""),
        name: String(item.name ?? "Série"),
        category: String(item.category_name ?? "Séries"),
        streamUrl: "",
        kind: "series" as const,
      })),
      epg: [],
    };
    return catalog;
  } catch {
    return { live: [], vod: [], series: [], epg: [] };
  }
}
