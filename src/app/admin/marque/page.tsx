import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { tenantById } from "@/lib/tenant";

export default async function BrandPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const tenant = await tenantById(user?.tenantId ?? null);
  return (
    <>
      <h1>{t.brand}</h1>
      <form className="card" action="/api/admin/brand" method="post">
        <label className="field">Nom<input name="name" defaultValue={tenant?.name ?? ""} required /></label>
        <label className="field">Logo (URL)<input name="logo" defaultValue={tenant?.logo_url ?? ""} /></label>
        <label className="field">Couleur principale<input name="primary" defaultValue={tenant?.color_primary ?? "#0f6e56"} /></label>
        <label className="field">Couleur d&apos;accent<input name="accent" defaultValue={tenant?.color_accent ?? "#c4a574"} /></label>
        <label className="field">Domaine<input name="domain" defaultValue={tenant?.custom_domain ?? ""} /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
    </>
  );
}
