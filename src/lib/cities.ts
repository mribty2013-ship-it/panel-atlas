export type CityPoint = { x: number; y: number; country: string };

const CITIES: Record<string, CityPoint> = {
  tanger: { x: 55.9, y: 8.4, country: "MA" },
  tetouan: { x: 57.9, y: 9.4, country: "MA" },
  "al hoceima": { x: 64.2, y: 12, country: "MA" },
  oujda: { x: 72.4, y: 16.2, country: "MA" },
  fes: { x: 59.6, y: 19, country: "MA" },
  meknes: { x: 57.2, y: 20, country: "MA" },
  rabat: { x: 51.5, y: 19.1, country: "MA" },
  casablanca: { x: 48.2, y: 22.1, country: "MA" },
  marrakech: { x: 46.5, y: 34.9, country: "MA" },
  agadir: { x: 39.4, y: 42.9, country: "MA" },
  laayoune: { x: 23.5, y: 64.6, country: "MA" },
  paris: { x: 90, y: 18, country: "FR" },
  madrid: { x: 90, y: 28, country: "ES" },
  bruxelles: { x: 90, y: 10, country: "BE" },
};

export function cityPoint(city: string | null | undefined): CityPoint {
  const key = (city ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();
  return CITIES[key] ?? { x: 90, y: 36, country: "XX" };
}
