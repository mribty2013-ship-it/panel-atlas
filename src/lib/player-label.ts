export function platformLabel(platform: string | null | undefined): string {
  const value = (platform ?? "").trim().toLowerCase();
  if (value === "android" || value === "phone") return "Android téléphone";
  if (value === "android_tv" || value === "tv" || value === "androidtv") return "Android TV / box TV";
  if (value === "tizen" || value === "samsung") return "Samsung Tizen";
  if (value === "webos" || value === "lg") return "LG webOS";
  if (value === "simulator") return "Simulateur";
  return platform?.trim() || "IA Player";
}
