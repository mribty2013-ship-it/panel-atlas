import { writeFile } from "node:fs/promises";

const config = {
  appId: "ma.panelatlas.app",
  appName: "Panel Atlas",
  webDir: "www",
  server: {
    allowNavigation: ["*"],
  },
  android: {
    allowMixedContent: false,
  },
};
await writeFile(new URL("./capacitor.config.json", import.meta.url), JSON.stringify(config, null, 2));
console.log("capacitor config written");
