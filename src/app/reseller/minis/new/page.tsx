import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";

export default async function NewMiniPage() {
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) redirect("/reseller");
  const { t } = await getDict();
  return (
    <>
      <h1>{t.createMini}</h1>
      <form className="card" action="/api/reseller/minis" method="post">
        <label className="field">{t.name}<input name="name" required /></label>
        <label className="field">{t.loginId}<input name="login" required /></label>
        <label className="field">{t.password}<input name="password" type="password" minLength={8} required /></label>
        <label className="field">{t.city}<input name="city" /></label>
        <label className="field">{t.phone}<input name="phone" /></label>
        <label className="field">{t.credits}<input name="credits" type="number" min={0} defaultValue={0} /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
    </>
  );
}
