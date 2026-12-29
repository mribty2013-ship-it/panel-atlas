import { headers } from "next/headers";
import QRCode from "qrcode";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";

export default async function StoreAdminPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const token = (await sql<{ signup_token: string }>("select signup_token from resellers where id = $1", [user!.resellerId]))[0];
  const host = (await headers()).get("host") ?? "127.0.0.1:3456";
  const url = `https://${host}/b/${token?.signup_token ?? ""}`;
  const qr = token ? await QRCode.toDataURL(url, { margin: 1, width: 220 }) : "";
  return (
    <>
      <h1>{t.store}</h1>
      <div className="card">
        <p className="muted">Boutique mobile privée, liée à votre lien d&apos;inscription.</p>
        {qr ? <img src={qr} alt="QR boutique" width={220} height={220} /> : null}
        <p><a href={`/b/${token?.signup_token ?? ""}`}>Ouvrir la boutique</a></p>
      </div>
    </>
  );
}
