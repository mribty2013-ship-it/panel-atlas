#!/usr/bin/env node
import { createHmac, randomBytes } from "node:crypto";

const base = (process.env.PANEL_URL || "http://127.0.0.1:3456").replace(/\/$/, "");
const tenant = process.env.IA_PLAYER_TENANT || "ATLAS";
const appKey = process.env.IA_PLAYER_APP_KEY || "";
if (!appKey) {
  console.error("IA_PLAYER_APP_KEY est requis.");
  process.exit(1);
}

const mac = process.env.IA_PLAYER_MAC || randomMac();
const deviceKey = process.env.IA_PLAYER_DEVICE_KEY || String(100000 + Math.floor(Math.random() * 900000));

function randomMac() {
  const bytes = randomBytes(6);
  bytes[0] = (bytes[0] | 0x02) & 0xfe;
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(":");
}

async function post(path, payload, token) {
  const body = JSON.stringify(payload ?? {});
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", appKey).update(`${timestamp}.POST.${path}.${body}`).digest("hex");
  const headers = {
    "Content-Type": "application/json",
    "X-Atlas-Tenant": tenant,
    "X-Atlas-Timestamp": timestamp,
    "X-Atlas-Signature": signature,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(base + path, { method: "POST", headers, body });
  const data = await response.json();
  if (!response.ok) throw new Error(`${path} ${response.status} ${data.error || ""}`);
  return data;
}

const registered = await post("/api/v1/device/register", {
  mac,
  deviceKey,
  appVersion: "sim-1.0",
  platform: "simulator",
  tenantCode: tenant,
});
const status = await post("/api/v1/device/status", {}, registered.token);
console.log(JSON.stringify({ mac, deviceKey, state: status.state, message: status.message }, null, 2));
if (status.state === "active") {
  const access = await post("/api/v1/device/access", {}, registered.token);
  console.log(JSON.stringify({ mode: access.mode, expiresAt: access.expiresAt }, null, 2));
}
