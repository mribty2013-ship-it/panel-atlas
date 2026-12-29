"use client";

import { useEffect, useState } from "react";

export function DailyStory({
  sales,
  expiring,
  owed,
  tip,
}: {
  sales: string;
  expiring: string;
  owed: string;
  tip: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const key = `atlas-story-${new Date().toISOString().slice(0, 10)}`;
    if (!localStorage.getItem(key)) setOpen(true);
  }, []);
  if (!open) return null;
  const slides = [
    ["Hier", sales, "ventes"],
    ["Aujourd'hui", expiring, "lignes expirent"],
    ["À suivre", owed, "encore dus"],
    ["Conseil", tip, ""],
  ];
  const slide = slides[step];
  function close() {
    localStorage.setItem(`atlas-story-${new Date().toISOString().slice(0, 10)}`, "1");
    setOpen(false);
  }
  return (
    <div className="story" role="dialog" aria-label="Récap du matin">
      <div className="story-card">
        <p className="eyebrow">Récap du matin</p>
        <h2>{slide[0]}</h2>
        <b>{slide[1]}</b>
        <p>{slide[2]}</p>
        <div className="row">
          {step < slides.length - 1 ? (
            <button className="btn" type="button" onClick={() => setStep(step + 1)}>Suivant</button>
          ) : (
            <button className="btn" type="button" onClick={close}>Entrer</button>
          )}
          <button className="btn secondary" type="button" onClick={close}>Passer</button>
        </div>
      </div>
    </div>
  );
}
