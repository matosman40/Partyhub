import { useEffect, useState } from 'react';
import type { EveningView } from '@partyhub/shared';

/** Mode Soirée : la suite proposée quand une partie se termine. Un seul geste lance le jeu suivant. */
export function SuiteSoiree({
  evening,
  onPick,
  onReplay,
  onEnd,
  compact = false,
}: {
  evening: EveningView;
  onPick: (gameId: string) => void;
  onReplay: () => void;
  onEnd: () => void;
  compact?: boolean;
}) {
  const [first, ...others] = evening.next;
  const size = compact ? 'small' : '';
  return (
    <div className={`soiree-suite ${compact ? 'is-compact' : ''}`} role="group" aria-label="La suite de la soirée">
      {first && (
        <button type="button" className={`btn primary ${size}`} onClick={() => onPick(first.id)}>
          Jeu suivant : {first.icon} {first.name}
        </button>
      )}
      {others.map((g) => (
        <button key={g.id} type="button" className={`btn ${size}`} onClick={() => onPick(g.id)}>
          {g.icon} {g.name}
        </button>
      ))}
      <button type="button" className={`btn ghost ${size}`} onClick={onReplay}>
        Rejouer
      </button>
      <button type="button" className={`btn ghost ${size}`} onClick={onEnd}>
        Terminer la soirée
      </button>
    </div>
  );
}

const DAY = 86_400_000;

/** Prochain minuit, sur l’horloge de cet écran. */
export function prochainMinuit(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/** Ce que l’écran montre : rien, une pastille, le grand décompte de la dernière minute, ou la fête. */
export function minuit(
  now: Date,
  evening: boolean,
): { mode: 'rien' | 'pastille' | 'decompte' | 'fete'; secondes: number; texte: string } {
  const nouvelAn = now.getMonth() === 11 && now.getDate() === 31;
  const premierJanvier = now.getMonth() === 0 && now.getDate() === 1;
  const depuis = now.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (depuis < 25_000 && (evening || premierJanvier)) {
    return {
      mode: 'fete',
      secondes: 0,
      texte: premierJanvier ? `Bonne année ${now.getFullYear()} !` : 'Il est minuit !',
    };
  }
  const reste = Math.max(0, prochainMinuit(now).getTime() - now.getTime());
  const secondes = Math.ceil(reste / 1000);
  // Le décompte n’a de sens que le soir.
  if (!(evening || nouvelAn) || reste > DAY / 3) return { mode: 'rien', secondes, texte: '' };
  if (secondes <= 60) return { mode: 'decompte', secondes, texte: String(secondes) };
  const minutes = Math.ceil(secondes / 60);
  const h = Math.floor(minutes / 60);
  const texte = h > 0 ? `${h} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
  return { mode: 'pastille', secondes, texte: `Minuit dans ${texte}` };
}

/**
 * Compte à rebours jusqu’à minuit. La dernière minute passe en plein écran, quel que soit le jeu : `onLastMinute`
 * met la partie en pause, pour que personne ne trinque en retard.
 */
export function Minuit({ evening, onLastMinute }: { evening: boolean; onLastMinute: () => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 250);
    return () => window.clearInterval(id);
  }, []);
  const etat = minuit(now, evening);
  const decompte = etat.mode === 'decompte';
  useEffect(() => {
    if (decompte) onLastMinute();
  }, [decompte]); // eslint-disable-line react-hooks/exhaustive-deps

  if (etat.mode === 'rien') return null;
  if (etat.mode === 'pastille') return <p className="minuit-pastille">{etat.texte}</p>;
  return (
    <div className={`minuit-plein is-${etat.mode}`} role="status">
      {decompte && <p>Remplissez les verres</p>}
      <strong key={etat.texte}>{etat.texte}</strong>
      {etat.mode === 'fete' && (
        <span className="minuit-confettis" aria-hidden="true">
          {Array.from({ length: 36 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.22}s` }} />
          ))}
        </span>
      )}
    </div>
  );
}
