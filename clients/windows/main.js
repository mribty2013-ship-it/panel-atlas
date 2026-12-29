const { app, BrowserWindow, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

function savedUrlPath() {
  return path.join(app.getPath("userData"), "backend-url.txt");
}

function readUrl() {
  const fromEnv = process.env.PANEL_BACKEND_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const saved = savedUrlPath();
  if (fs.existsSync(saved)) return fs.readFileSync(saved, "utf8").trim().replace(/\/$/, "");
  const bundled = path.join(__dirname, "backend-url.txt");
  if (fs.existsSync(bundled)) return fs.readFileSync(bundled, "utf8").trim().replace(/\/$/, "");
  return "";
}

function openPanel(origin) {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 390,
    minHeight: 640,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadURL(origin + "/");
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin)) return { action: "allow" };
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(origin) && !url.startsWith("file:")) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
}

function askUrl() {
  const win = new BrowserWindow({
    width: 520,
    height: 280,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const html = `<!doctype html><html lang="fr"><body style="font-family:sans-serif;padding:24px;background:#f4f1ea">
    <h1>Panel Atlas</h1>
    <p>Adresse du serveur hébergé</p>
    <form id="f"><input id="u" style="width:100%;padding:10px" placeholder="https://votre-serveur" />
    <button style="margin-top:12px;padding:10px 16px">Ouvrir</button></form>
    <script>
      document.getElementById("f").onsubmit = (e) => {
        e.preventDefault();
        const url = document.getElementById("u").value.trim();
        location.href = "panel://save?url=" + encodeURIComponent(url);
      };
    </script></body></html>`;
  win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("panel://save")) return;
    event.preventDefault();
    const target = new URL(url).searchParams.get("url")?.trim().replace(/\/$/, "") ?? "";
    if (!/^https:\/\//.test(target)) return;
    fs.writeFileSync(savedUrlPath(), target);
    win.close();
    openPanel(target);
  });
}

app.whenReady().then(() => {
  const origin = readUrl();
  if (/^https:\/\//.test(origin)) openPanel(origin);
  else askUrl();
});
app.on("window-all-closed", () => app.quit());
