const RELEASES = "https://api.github.com/repos/mribty2013-ship-it/vex-player-releases/releases?per_page=100";
export const RELEASES_PAGE = "https://github.com/mribty2013-ship-it/vex-player-releases/releases";

export type PlayerDownload = {
  platform: string;
  label: string;
  version: string | null;
  href: string;
  file: string | null;
};

type Asset = { name: string; browser_download_url: string };
type Release = { tag_name: string; published_at?: string; assets: Asset[] };

let cache: { at: number; links: PlayerDownload[] } | null = null;

function pick(releases: Release[], test: (name: string) => boolean): { version: string; href: string; file: string } | null {
  for (const release of releases) {
    const asset = release.assets.find((item) => test(item.name.toLowerCase()));
    if (asset) return { version: release.tag_name, href: asset.browser_download_url, file: asset.name };
  }
  return null;
}

function smartTvRank(tag: string): number[] | null {
  const match = tag.trim().toLowerCase().match(/^smart-tv-v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

function latestSmartTv(releases: Release[]): Release[] {
  return releases
    .filter((release) => release.tag_name.toLowerCase().startsWith("smart-tv-"))
    .sort((left, right) => {
      const a = smartTvRank(left.tag_name);
      const b = smartTvRank(right.tag_name);
      if (a && b) {
        for (let i = 0; i < 3; i += 1) {
          if (a[i] !== b[i]) return b[i] - a[i];
        }
      }
      return (right.published_at ?? "").localeCompare(left.published_at ?? "");
    });
}

export async function playerDownloads(): Promise<PlayerDownload[]> {
  if (cache && Date.now() - cache.at < 60 * 60 * 1000) return cache.links;
  let releases: Release[] = [];
  try {
    const response = await fetch(RELEASES, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "panel-atlas" },
      next: { revalidate: 3600 },
    });
    if (response.ok) releases = (await response.json()) as Release[];
  } catch {
    releases = [];
  }
  const phone = pick(releases, (name) => name.endsWith(".apk") && name.includes("phone"));
  const tv = pick(releases, (name) => name.endsWith(".apk") && (name.includes("-tv.") || name.includes("-tv-")));
  const smartTv = latestSmartTv(releases);
  const tizen = pick(smartTv, (name) => name.endsWith(".wgt"));
  const webos = pick(smartTv, (name) => name.endsWith(".ipk"));
  const links: PlayerDownload[] = [
    { platform: "android", label: "Android téléphone", version: phone?.version ?? null, href: phone?.href ?? RELEASES_PAGE, file: phone?.file ?? null },
    { platform: "android_tv", label: "Android TV / box TV", version: tv?.version ?? null, href: tv?.href ?? RELEASES_PAGE, file: tv?.file ?? null },
    { platform: "tizen", label: "Samsung Tizen", version: tizen?.version ?? null, href: tizen?.href ?? RELEASES_PAGE, file: tizen?.file ?? null },
    { platform: "webos", label: "LG webOS", version: webos?.version ?? null, href: webos?.href ?? RELEASES_PAGE, file: webos?.file ?? null },
  ];
  cache = { at: Date.now(), links };
  return links;
}
