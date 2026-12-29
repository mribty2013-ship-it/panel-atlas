export function assertSameOrigin(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) return Response.json({ error: "forbidden" }, { status: 403 });
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return Response.json({ error: "forbidden" }, { status: 403 });
  return null;
}
