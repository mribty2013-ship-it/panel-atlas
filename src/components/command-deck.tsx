"use client";

import { useRef, useState } from "react";

type Card = { title: string; value: string; hint?: string; href?: string };
type Result = { answer: string; cards: Card[]; actionId: string | null; actionLabel: string | null };

export function CommandDeck({ locale }: { locale: "fr" | "ar" }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function ask(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setDone("");
    const response = await fetch("/api/command", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: clean }),
    });
    setBusy(false);
    if (!response.ok) {
      setResult({ answer: "La commande n'a pas pu être lue.", cards: [], actionId: null, actionLabel: null });
      return;
    }
    setResult((await response.json()) as Result);
  }

  function speak() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      setDone(locale === "ar" ? "الصوت غير متاح هنا." : "La voix n'est pas disponible sur ce navigateur.");
      return;
    }
    const recognition = new Speech();
    recognition.lang = locale === "ar" ? "ar-MA" : "fr-FR";
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const text = event.results[0]?.[0]?.transcript ?? "";
      setQuestion(text);
      void ask(text);
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  async function confirm() {
    if (!result?.actionId) return;
    setBusy(true);
    const response = await fetch("/api/command/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actionId: result.actionId }),
    });
    setBusy(false);
    if (navigator.vibrate) navigator.vibrate(16);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setDone(body?.error && body.error !== "action" ? body.error : "Action refusée.");
      return;
    }
    setDone(locale === "ar" ? "تم التنفيذ." : "C'est fait.");
    if (response.ok) setResult({ ...result, actionId: null, actionLabel: null });
  }

  return (
    <section className="command">
      <p className="eyebrow">{locale === "ar" ? "قل ما تريد" : "Dites ce que vous voulez"}</p>
      <h1>{locale === "ar" ? "أطلس يستمع." : "Atlas écoute."}</h1>
      <form
        className="command-bar"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(question);
        }}
      >
        <input
          ref={input}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={locale === "ar" ? "فعّل جهازا" : "activer un appareil"}
          aria-label="Commande"
        />
        <button className="icon-btn" type="button" onClick={speak} aria-pressed={listening}>
          {listening ? "●" : "◉"}
        </button>
        <button className="btn" type="submit" disabled={busy}>
          {locale === "ar" ? "أرسل" : "Envoyer"}
        </button>
      </form>
      <div className="hints">
        {["activer un appareil", "chkoun ma khallsch?", "jdd appareil Karim", "beIN à Casa"].map((hint) => (
          <button key={hint} className="chip" type="button" onClick={() => { setQuestion(hint); void ask(hint); }}>
            {hint}
          </button>
        ))}
      </div>
      {busy ? <div className="skeleton" /> : null}
      {result ? (
        <div className="answer">
          <p>{result.answer}</p>
          <div className="live-cards">
            {result.cards.map((card) => (
              <a key={`${card.title}-${card.value}`} className="live-card" href={card.href ?? "#"}>
                <span>{card.title}</span>
                <b>{card.value}</b>
                {card.hint ? <small>{card.hint}</small> : null}
              </a>
            ))}
          </div>
          {result.actionId ? (
            <button className="btn confirm" type="button" onClick={() => void confirm()} disabled={busy}>
              {result.actionLabel}
            </button>
          ) : null}
        </div>
      ) : null}
      {done ? <p className="done">{done}</p> : null}
    </section>
  );
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
  interface SpeechRecognition {
    lang: string;
    start: () => void;
    onresult: ((event: SpeechRecognitionEvent) => void) | null;
    onend: (() => void) | null;
  }
  interface SpeechRecognitionEvent {
    results: { [index: number]: { [index: number]: { transcript: string } } };
  }
}
