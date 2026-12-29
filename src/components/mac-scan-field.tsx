"use client";

import { useRef, useState } from "react";

function macFromScan(raw: string): string {
  const text = raw.trim().toUpperCase();
  const grouped = text.match(/[0-9A-F]{2}(?::[0-9A-F]{2}){5}/);
  if (grouped) return grouped[0];
  const hex = text.replace(/[^0-9A-F]/g, "");
  if (hex.length >= 12) return hex.slice(0, 12).match(/.{2}/g)!.join(":");
  return raw.trim();
}

export function MacScanField({ name, defaultValue }: { name: string; defaultValue?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");

  async function scan() {
    const Detector = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!Detector) {
      setNote("Le scan n'est pas disponible sur ce navigateur. Saisissez le MAC.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();
      const detector = new Detector({ formats: ["qr_code"] });
      const started = Date.now();
      let found = "";
      while (!found && Date.now() - started < 8000) {
        const codes = await detector.detect(video);
        found = codes[0]?.rawValue ?? "";
        if (!found) await new Promise((resolve) => setTimeout(resolve, 200));
      }
      stream.getTracks().forEach((track) => track.stop());
      if (!found) {
        setNote("Aucun QR lu. Saisissez le MAC.");
        return;
      }
      if (input.current) input.current.value = macFromScan(found);
      setNote("MAC lu.");
    } catch {
      setNote("Caméra indisponible. Saisissez le MAC.");
    }
  }

  return (
    <label className="field">
      MAC
      <input ref={input} name={name} defaultValue={defaultValue} placeholder="XX:XX:XX:XX:XX:XX" required />
      <button className="btn secondary" type="button" onClick={() => void scan()}>Scanner le QR</button>
      {note ? <span className="muted">{note}</span> : null}
    </label>
  );
}
