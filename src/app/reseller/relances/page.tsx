import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { followCounts, type FollowFilter } from "@/lib/followup";
import { FollowBoard } from "@/components/follow-board";
import { Stat } from "@/components/shell";
import { formatInt } from "@/lib/period";

export default async function ResellerFollowup({
  searchParams,
}: {
  searchParams: Promise<{ filtre?: string; q?: string }>;
}) {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const params = await searchParams;
  const filter: FollowFilter = params.filtre === "expired" || params.filtre === "active" ? params.filtre : "soon";
  const kind = user?.parentResellerId ? "mini" : "grossiste";
  const counts = await followCounts(kind, user!.resellerId);
  return (
    <>
      <h1>{t.followup}</h1>
      <div className="grid stats">
        <Stat label={t.soon} value={formatInt(counts.soon, locale)} />
        <Stat label={t.expired} value={formatInt(counts.expired, locale)} />
        <Stat label={t.active} value={formatInt(counts.active, locale)} />
      </div>
      <div style={{ marginTop: 12 }}>
        <FollowBoard
          kind={kind}
          resellerId={user!.resellerId}
          filter={filter}
          query={params.q?.trim() ?? ""}
          basePath="/reseller/relances"
          renewAction="/api/renew"
        />
      </div>
    </>
  );
}
