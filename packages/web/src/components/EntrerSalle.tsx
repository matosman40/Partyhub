import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { isValidRoomCode, ROOM_CODE_MAX_LENGTH } from '@partyhub/shared';
import { api } from '../api.js';
import { lireDernierePlace } from '../seat/derniere-place.js';
import { QrScanner, canScanQr } from './QrScanner.js';

export interface SalleOuverte {
  code: string;
  jeu: string;
  joueurs: number;
}

/** Extrait le code de salle d’un QR code (lien /j/CODE) ou d’un code saisi à la main. */
export function codeFromScan(value: string): string | null {
  const fromLink = value.match(/\/j\/([0-9]{4,6})(?:[/?#]|$)/);
  if (fromLink?.[1]) return fromLink[1];
  const bare = value.trim();
  return isValidRoomCode(bare) ? bare : null;
}

const RELECTURE_MS = 5000;

/** Salles ouvertes, relues tant que la page est visible : la salle suivante apparaît toute seule. */
function useSallesOuvertes(): SalleOuverte[] {
  const [salles, setSalles] = useState<SalleOuverte[]>([]);
  useEffect(() => {
    let fini = false;
    const lire = () => {
      if (document.hidden) return;
      const place = lireDernierePlace();
      void api<{ salles: SalleOuverte[] }>('/api/salles-ouvertes', {
        headers: place ? { 'X-Place': place.token } : {},
      })
        .then((res) => !fini && setSalles(res.salles))
        .catch(() => undefined);
    };
    lire();
    const relecture = window.setInterval(lire, RELECTURE_MS);
    document.addEventListener('visibilitychange', lire);
    return () => {
      fini = true;
      window.clearInterval(relecture);
      document.removeEventListener('visibilitychange', lire);
    };
  }, []);
  return salles;
}

export function ListeSalles({ salles, onChoix }: { salles: SalleOuverte[]; onChoix: (code: string) => void }) {
  if (salles.length === 0) return null;
  return (
    <section className="stack" aria-label="Salles ouvertes">
      <h3>{salles.length > 1 ? 'Salles ouvertes' : 'Une salle est ouverte'}</h3>
      {salles.map((s) => (
        <button key={s.code} type="button" className="btn primary big" onClick={() => onChoix(s.code)}>
          Rejoindre {s.jeu} ({s.joueurs} joueur{s.joueurs > 1 ? 's' : ''}, code {s.code})
        </button>
      ))}
    </section>
  );
}

/** Entrer dans une salle : d’un appui si elle est ouverte, sinon par le code ou le QR code. */
export function EntrerSalle({ codeInitial = '', focus = false }: { codeInitial?: string; focus?: boolean }) {
  const navigate = useNavigate();
  const salles = useSallesOuvertes();
  const [code, setCode] = useState(codeInitial.replace(/\D/g, '').slice(0, ROOM_CODE_MAX_LENGTH));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function verifyAndGo(clean: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ exists: boolean }>(`/api/rooms/${encodeURIComponent(clean)}`);
      if (!res.exists) {
        setError('Code inconnu. Vérifiez le code affiché sur l’écran.');
        return;
      }
      navigate(`/j/${clean}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim();
    if (!isValidRoomCode(clean)) {
      setError('Le code de salle comporte de 4 à 6 chiffres.');
      return;
    }
    void verifyAndGo(clean);
  }

  function onScanned(value: string) {
    setScanning(false);
    const found = codeFromScan(value);
    if (!found) {
      setError('Ce QR code ne correspond pas à une salle PartyHub.');
      return;
    }
    setCode(found);
    void verifyAndGo(found);
  }

  if (scanning) return <QrScanner onResult={onScanned} onClose={() => setScanning(false)} />;

  return (
    <div className="stack">
      <ListeSalles salles={salles} onChoix={(c) => navigate(`/j/${c}`)} />
      <form className="stack" onSubmit={submit}>
        <label className="field big-field">
          <span>Code affiché sur l’écran</span>
          <input
            className="code-input"
            value={code}
            placeholder="1234"
            maxLength={ROOM_CODE_MAX_LENGTH}
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, ROOM_CODE_MAX_LENGTH))}
            autoFocus={focus}
          />
        </label>
        <button type="submit" className={`btn big${salles.length > 0 ? '' : ' primary'}`} disabled={busy}>
          {busy ? 'Vérification…' : 'Continuer'}
        </button>
        {canScanQr() && (
          <button type="button" className="btn big" disabled={busy} onClick={() => setScanning(true)}>
            Scanner le QR code
          </button>
        )}
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
