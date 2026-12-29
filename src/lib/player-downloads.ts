const RELEASES = "https://api.github.com/repos/mribty2013-ship-it/vex-player-releases/releases?per_page=20";
export const RELEASES_PAGE = "https://github.com/mribty2013-ship-it/vex-player-releases/releases";

export type PlayerDownload = {
  platform: string;
  label: string;
  version: string | null;
  href: string;
  file: string | null;
};

type Asset = { name: string; browser_download_url: string };
type Release = { tag_name: string; assets: Asset[] };

let cache: { at: number; links: PlayerDownload[] } | null = null;

function pick(releases: Release[], test: (name: string) => boolean): { version: string; href: string; file: string } | null {
  for (const release of releases) {
    const asset = release.assets.find((item) => test(item.name.toLowerCase()));
    if (asset) return { version: release.tag_name, href: asset.browser_download_url, file: asset.name };
  }
  return null;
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
  const tizen = pick(releases, (name) => name.endsWith(".wgt") || name.includes("tizen"));
  const webos = pick(releases, (name) => name.endsWith(".ipk") || name.includes("webos"));
  const links: PlayerDownload[] = [
    { platform: "android", label: "Android téléphone", version: phone?.version ?? null, href: phone?.href ?? RELEASES_PAGE, file: phone?.file ?? null },
    { platform: "android_tv", label: "Android TV / box TV", version: tv?.version ?? null, href: tv?.href ?? RELEASES_PAGE, file: tv?.file ?? null },
    { platform: "tizen", label: "Samsung Tizen", version: tizen?.version ?? null, href: tizen?.href ?? RELEASES_PAGE, file: tizen?.file ?? null },
    { platform: "webos", label: "LG webOS", version: webos?.version ?? null, href: webos?.href ?? RELEASES_PAGE, file: webos?.file ?? null },
  ];
  cache = { at: Date.now(), links };
  return links;
}
