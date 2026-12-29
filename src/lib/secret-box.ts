import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { sql } from "./db";

async function boxKey(): Promise<Buffer> {
  const existing = await sql<{ value: string }>("select value from app_secrets where key = 'settings_box'");
  if (existing[0]?.value && /^[a-f0-9]{64}$/.test(existing[0].value)) {
    return Buffer.from(existing[0].value, "hex");
  }
  const generated = randomBytes(32).toString("hex");
  await sql(
    `insert into app_secrets (key, value) values ('settings_box', $1)
     on conflict (key) do nothing`,
    [generated],
  );
  const stored = await sql<{ value: string }>("select value from app_secrets where key = 'settings_box'");
  return Buffer.from(stored[0]?.value ?? generated, "hex");
}

export async function sealSecret(plain: string): Promise<string> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await boxKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `enc:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

export async function openSecret(value: string): Promise<string> {
  if (!value.startsWith("enc:")) return value;
  const [, ivHex, tagHex, dataHex] = value.split(":");
  if (!ivHex || !tagHex || !dataHex) return "";
  const decipher = createDecipheriv("aes-256-gcm", await boxKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}
