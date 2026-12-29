import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { getSessionUser } from "@/lib/auth";

export default async function NewResellerPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const parents = await sql<{ id: string; name: string }>(
    `select r.id, u.name from resellers r join users u on u.id = r.user_id
     where r.parent_reseller_id is null and r.tenant_id = $1 order by u.name`,
    [user?.tenantId],
  );
  return (
    <>
      <h1>{t.createReseller}</h1>
      <form className="card" action="/api/admin/resellers" method="post">
        <label className="field">
          {t.name}
          <input name="name" required />
        </label>
        <label className="field">
          {t.loginId}
          <input name="login" required />
        </label>
        <label className="field">
          {t.password}
          <input name="password" type="password" required minLength={8} />
        </label>
        <label className="field">
          {t.city}
          <input name="city" />
        </label>
        <label className="field">
          {t.phone}
          <input name="phone" />
        </label>
        <label className="field">
          {t.credits}
          <input name="credits" type="number" min={0} defaultValue={0} />
        </label>
        <label className="field">
          {t.parent}
          <select name="parentId" defaultValue="">
            <option value="">{t.none}</option>
            {parents.map((parent) => (
              <option key={parent.id} value={parent.id}>
                {parent.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit">
          {t.save}
        </button>
      </form>
    </>
  );
}
