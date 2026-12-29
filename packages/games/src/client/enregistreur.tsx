import { useEffect, useRef, useState } from 'react';
import { canUseMedia, readMediaPrefs, requestMicrophone } from './media.js';
import { recordVoice, type VoiceRecording } from './voice.js';

/** Une prise de son au téléphone : bouton, compte à rebours, réécoute. `onSon` reçoit l’enregistrement. */
export function Enregistreur({
  ms,
  fait,
  disabled,
  onSon,
}: {
  ms: number;
  fait: boolean;
  disabled?: boolean;
  onSon: (son: string) => Promise<unknown>;
}) {
  const [actif, setActif] = useState(false);
  const [apercu, setApercu] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prise = useRef<VoiceRecording | null>(null);
  useEffect(() => () => prise.current?.cancel(), []);

  async function enregistrer() {
    setError(null);
    if (!canUseMedia()) {
      setError('Micro indisponible : ouvrez PartyHub en HTTPS, certificat installé.');
      return;
    }
    try {
      const flux = await requestMicrophone(readMediaPrefs());
      setActif(true);
      prise.current = recordVoice(flux, ms);
      const son = await prise.current.done;
      setApercu(son);
      await onSon(son);
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Accès au micro refusé. Autorisez-le dans les réglages du navigateur.'
          : 'L’enregistrement a échoué. Réessayez.',
      );
    }
    prise.current = null;
    setActif(false);
  }

  return (
    <div className="enregistreur">
      <button
        type="button"
        className={`tl-gros ${actif ? 'is-actif' : ''}`}
        style={actif ? { animationDuration: `${ms}ms` } : undefined}
        disabled={actif || disabled}
        onClick={() => void enregistrer()}
      >
        {actif ? '🔴 Allez-y !' : fait ? 'Refaire la prise' : '🎤 Enregistrer'}
      </button>
      {apercu && !actif && <audio controls src={apercu} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
