import { getDict } from "@/lib/i18n";
import { followCounts, type FollowFilter } from "@/lib/followup";
import { FollowBoard } from "@/components/follow-board";
import { Stat } from "@/components/shell";
import { formatInt } from "@/lib/period";
import { getSessionUser } from "@/lib/auth";

export default async function AdminFollowup({
  searchParams,
}: {
  searchParams: Promise<{ filtre?: string; q?: string }>;
}) {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const params = await searchParams;
  const filter: FollowFilter = params.filtre === "expired" || params.filtre === "active" ? params.filtre : "soon";
  const counts = await followCounts("admin", null, user?.tenantId ?? null);
  return (
    <>
      <h1>{t.followup}</h1>
      <p className="muted">
        {t.soon}: {counts.days} j
      </p>
      <div className="grid stats">
        <Stat label={t.soon} value={formatInt(counts.soon, locale)} />
        <Stat label={t.expired} value={formatInt(counts.expired, locale)} />
        <Stat label={t.active} value={formatInt(counts.active, locale)} />
      </div>
      <div style={{ marginTop: 12 }}>
        <FollowBoard
          kind="admin"
          resellerId={null}
          filter={filter}
          query={params.q?.trim() ?? ""}
          basePath="/admin/relances"
          renewAction="/api/renew"
          tenantId={user?.tenantId ?? null}
        />
      </div>
    </>
  );
}
