export function MacTransferForm({
  subscriptionId,
  currentMac,
  blockedMessage,
  admin,
}: {
  subscriptionId: string;
  currentMac: string | null;
  blockedMessage: string | null;
  admin: boolean;
}) {
  const locked = Boolean(currentMac && blockedMessage);
  return (
    <div className="card" style={{ marginTop: 8 }}>
      <p className="muted">{currentMac ? `MAC actuel ${currentMac}` : "Aucun MAC lié"}</p>
      {blockedMessage ? <p className="error">{blockedMessage}</p> : null}
      {locked ? (
        <>
          <button className="btn secondary" type="button" disabled>
            Transférer vers un nouveau MAC
          </button>
          {!admin ? (
            <form action="/api/tickets" method="post" style={{ marginTop: 8 }}>
              <input type="hidden" name="kind" value="mac_exception" />
              <input type="hidden" name="subscriptionId" value={subscriptionId} />
              <label className="field">
                Nouveau MAC
                <input name="newMac" required placeholder="XX:XX:XX:XX:XX:XX" />
              </label>
              <label className="field">
                Motif de l&apos;exception
                <input name="reason" required minLength={8} placeholder="Appareil remplacé, panne…" />
              </label>
              <button className="btn" type="submit">Demander une exception</button>
            </form>
          ) : (
            <p className="muted">Une exception passe par un ticket escaladé.</p>
          )}
        </>
      ) : (
        <form action="/api/mac-transfer" method="post">
          <label className="field">
            {currentMac ? "Nouveau MAC" : "MAC"}
            <input name="newMac" required placeholder="XX:XX:XX:XX:XX:XX" pattern="([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}" />
          </label>
          <label className="field">
            Clé appareil (optionnel)
            <input name="deviceKey" />
          </label>
          <input type="hidden" name="subscriptionId" value={subscriptionId} />
          <button className="btn" type="submit">
            {currentMac ? "Transférer vers un nouveau MAC" : "Lier un MAC"}
          </button>
        </form>
      )}
    </div>
  );
}
