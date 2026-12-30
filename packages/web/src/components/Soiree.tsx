import { Animateur, useRemaining } from '@partyhub/games/client';
import { useEffect, useState } from 'react';
import type { EveningHandicaps, EveningView } from '@partyhub/shared';

/** Mode Soirée : la suite proposée quand une partie se termine. Un seul geste lance le jeu suivant. */
export function SuiteSoiree({
  evening,
  onPick,
  onReplay,
  onEnd,
  onHandicaps,
  onAttendre,
  now,
  compact = false,
}: {
  evening: EveningView;
  onPick: (gameId: string) => void;
  onReplay: () => void;
  onEnd: () => void;
  /** Active ou coupe le fil rouge des handicaps. */
  onHandicaps?: (on: boolean) => void;
  /** Suspend le départ automatique du jeu suivant (grand bordel). */
  onAttendre?: () => void;
  /** Heure de la salle, pour le compte à rebours. */
  now?: number;
  compact?: boolean;
}) {
  const [first, ...others] = evening.next;
  const { programme } = evening;
  const suiteA = programme?.suiteA ?? null;
  const reste = useRemaining(suiteA ?? undefined, now ?? 0);
  const dernier = programme && first && programme.jeux.at(-1)?.id === first.id;
  const size = compact ? 'small' : '';
  return (
    <div className={`soiree-suite ${compact ? 'is-compact' : ''}`} role="group" aria-label="La suite de la soirée">
      {first && (
        <button type="button" className={`btn primary ${size}`} onClick={() => onPick(first.id)}>
          Jeu suivant : {first.icon} {first.name}
          {dernier && ' (points doublés)'}
          {suiteA !== null && now !== undefined && <span aria-hidden="true">{` · ${Math.ceil(reste / 1000)} s`}</span>}
        </button>
      )}
      {others.map((g) => (
        <button key={g.id} type="button" className={`btn ${size}`} onClick={() => onPick(g.id)}>
          {g.icon} {g.name}
        </button>
      ))}
      {suiteA !== null && onAttendre && (
        <button type="button" className={`btn ${size}`} onClick={onAttendre}>
          Attendre
        </button>
      )}
      <button type="button" className={`btn ghost ${size}`} onClick={onReplay}>
        Rejouer
      </button>
      {onHandicaps && evening.handicaps && (
        <button
          type="button"
          className={`btn ghost ${size}`}
          aria-pressed={evening.handicaps.on}
          onClick={() => onHandicaps(!evening.handicaps!.on)}
        >
          Handicaps : {evening.handicaps.on ? 'oui' : 'non'}
        </button>
      )}
      <button type="button" className={`btn ghost ${size}`} onClick={onEnd}>
        Terminer la soirée
      </button>
    </div>
  );
}

/** TV : le perdant découvre son handicap, sous les résultats. */
export function AnnonceHandicap({ handicaps }: { handicaps: EveningHandicaps | undefined }) {
  const dernier = handicaps?.dernier;
  if (!dernier) return null;
  return (
    <div key={dernier.texte} className="handicap-annonce" role="status">
      <Animateur humeur="amoche" />
      <p>Handicap pour {dernier.name}, jusqu’à la fin de la soirée</p>
      <strong>{dernier.texte}</strong>
    </div>
  );
}

/** TV, entre deux jeux : qui doit faire quoi. */
export function ListeHandicaps({ handicaps }: { handicaps: EveningHandicaps | undefined }) {
  if (!handicaps?.on || handicaps.liste.length === 0) return null;
  return (
    <ul className="handicap-liste" aria-label="Handicaps de la soirée">
      {handicaps.liste.map((h) => (
        <li key={h.playerId}>
          <strong>{h.name}</strong> {h.textes.join(' · ')}
        </li>
      ))}
    </ul>
  );
}

/** Téléphone : ses propres handicaps d’abord, ceux des autres à la demande, pour les dénoncer. */
export function MesHandicaps({ handicaps, playerId }: { handicaps: EveningHandicaps | undefined; playerId: string }) {
  if (!handicaps?.on || handicaps.liste.length === 0) return null;
  const moi = handicaps.liste.find((h) => h.playerId === playerId);
  const autres = handicaps.liste.filter((h) => h.playerId !== playerId);
  return (
    <details className={`handicap-moi ${moi ? 'is-puni' : ''}`}>
      <summary>
        {moi ? (
          <>
            <span aria-hidden="true">🎭</span> {moi.textes.join(' · ')}
          </>
        ) : (
          'Handicaps des autres'
        )}
      </summary>
      {autres.length === 0 && <p>Vous êtes seul dans ce cas.</p>}
      {autres.map((h) => (
        <p key={h.playerId}>
          <strong>{h.name}</strong> {h.textes.join(' · ')}
        </p>
      ))}
    </details>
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
