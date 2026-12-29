import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  canUseMedia,
  deviceReady,
  motionToAsk,
  onDevicesChange,
  prepareDevices,
  readMediaPrefs,
  releaseDevices,
  requestMotionAccess,
} from '@partyhub/games/client';

const SKIP_KEY = 'ph:appareils-plus-tard';

function skipped(): boolean {
  try {
    return sessionStorage.getItem(SKIP_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Une seule autorisation pour toute la soirée : micro, caméra et mouvement sont demandés ensemble, dans le salon.
 * Les jeux s’en servent ensuite sans rien redemander (voir `prepareDevices`).
 */
export function PreparerTelephone() {
  const ready = useSyncExternalStore(
    onDevicesChange,
    () => deviceReady('micro') || deviceReady('camera'),
    () => false,
  );
  const [hidden, setHidden] = useState(skipped);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Page quittée : micro et caméra s’éteignent.
  useEffect(() => {
    window.addEventListener('pagehide', releaseDevices);
    return () => window.removeEventListener('pagehide', releaseDevices);
  }, []);

  async function prepare() {
    setBusy(true);
    // Le mouvement d’abord : iOS n’accepte cette demande que dans l’appui lui-même.
    const motion = motionToAsk() ? await requestMotionAccess() : 'granted';
    const got = await prepareDevices(readMediaPrefs());
    setBusy(false);
    const missing = [
      !got.micro && 'le micro',
      !got.camera && 'la caméra',
      motion !== 'granted' && 'le mouvement',
    ].filter(Boolean);
    setNote(
      missing.length > 0
        ? `Sans ${missing.join(', ')}, certains jeux seront limités. Vous pouvez l’autoriser dans les réglages du navigateur.`
        : null,
    );
  }

  function later() {
    try {
      sessionStorage.setItem(SKIP_KEY, '1');
    } catch {
      /* le choix vaut pour cette page */
    }
    setHidden(true);
  }

  if (ready) {
    return <p className="prep-ok">Téléphone prêt ✔ {note && <span className="muted small">{note}</span>}</p>;
  }
  if (hidden || !canUseMedia()) return null;
  return (
    <section className="prep-card" aria-labelledby="prep-title">
      <h3 id="prep-title">Préparer mon téléphone</h3>
      <p>Autorisez le micro, la caméra et le mouvement une seule fois, pour tous les jeux de la soirée.</p>
      <div className="prep-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void prepare()}>
          {busy ? 'Un instant…' : 'Autoriser'}
        </button>
        <button type="button" className="link-btn" onClick={later}>
          Plus tard
        </button>
      </div>
      <p className="muted small">Un jeu ne s’en sert que lorsqu’il l’annonce, et rien n’est gardé sans votre accord.</p>
      {note && <p className="notice small">{note}</p>}
    </section>
  );
}
