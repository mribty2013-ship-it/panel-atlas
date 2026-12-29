import { loadCatalog } from "@/lib/player-catalog";
import { bearerToken, verifySignedRequest } from "@/lib/device-auth";
import { deviceAccess, deviceLine } from "@/lib/player";

export async function POST(request: Request) {
  const raw = await request.text();
  const auth = await verifySignedRequest(request, raw);
  if (!auth.ok) return new Response(auth.error, { status: auth.status });
  const token = bearerToken(request);
  const access = await deviceAccess(auth.tenantId, token, new URL(request.url).origin);
  const line = await deviceLine(auth.tenantId, token);
  if (!access || !line) return new Response("Accès indisponible.", { status: 403 });
  const catalog = await loadCatalog({
    tenantId: line.tenant_id,
    requestOrigin: new URL(request.url).origin,
    username: line.line_username,
    password: line.line_password,
  });
  const lines = ["#EXTM3U"];
  for (const item of [...catalog.live, ...catalog.vod]) {
    if (!item.streamUrl) continue;
    lines.push(`#EXTINF:-1 group-title="${item.category.replace(/"/g, "")}",${item.name}`);
    lines.push(item.streamUrl);
  }
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "audio/x-mpegurl; charset=utf-8", "Cache-Control": "no-store" },
  });
}
