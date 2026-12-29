import { useState } from 'react';
import type { PlayerViewProps } from './types.js';
import { Objet } from './Objet.js';
import { TimerBar } from './ui.js';

/** Briques d’écran des petits jeux de soirée. */
export type Send = PlayerViewProps['send'];

/** Envoi d’une action : bouton bloqué pendant l’attente, et message du serveur s’il refuse. */
export function useEnvoi(send: Send) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    busy,
    error,
    setError,
    envoyer: async (type: string, payload: unknown = {}): Promise<boolean> => {
      setBusy(true);
      setError(null);
      const r = await send(type, payload);
      setBusy(false);
      if (!r.ok) setError(r.error ?? 'Refusé');
      return r.ok;
    },
  };
}

export function Erreur({ texte }: { texte: string | null }) {
  if (!texte) return null;
  return (
    <p className="error" role="alert">
      {texte}
    </p>
  );
}

/** Écran de téléphone quand il n’y a rien à faire. */
export function Patience({ icone, titre, texte }: { icone: string; titre: string; texte: string }) {
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-icone" aria-hidden="true">
        <Objet e={icone} />
      </p>
      <h2>{titre}</h2>
      <p>{texte}</p>
    </section>
  );
}

/** Bas de l’écran TV pendant que tout le monde travaille sur son téléphone. */
export function EnCours({
  remaining,
  total,
  attente,
  texte,
}: {
  remaining: number;
  total: number;
  attente?: readonly string[];
  texte?: string;
}) {
  return (
    <div className="db-pied">
      <TimerBar remaining={remaining} total={total} />
      <p className="tl-grand">
        {texte ?? (attente && attente.length > 0 ? `On attend : ${attente.join(', ')}` : 'Tout le monde a fini.')}
      </p>
    </div>
  );
}

export const EQUIPES = ['Les roses', 'Les bleus'] as const;

/** Les deux équipes et leur score. Rien quand chacun joue pour soi. */
export function Equipes({
  equipes,
  active,
}: {
  equipes: Array<{ noms: string[]; points: number }> | null;
  active: number | null;
}) {
  if (!equipes) return null;
  return (
    <div className="mj-equipes">
      {equipes.map((e, i) => (
        <p key={i} className={`mj-equipe is-${i} ${active === i ? 'is-active' : ''}`}>
          <strong>
            <Objet e={i === 0 ? 'buzzer-rose' : 'buzzer-bleu'} /> {EQUIPES[i]} : {e.points}
          </strong>
          <span>{e.noms.join(', ')}</span>
        </p>
      ))}
    </div>
  );
}
