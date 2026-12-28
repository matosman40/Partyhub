import { useEffect } from 'react';
import { Cadran } from '../../client/Cadran.js';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Equipes, EQUIPES } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { TroisManchesPublic } from '../module.js';

export const REGLES: Record<number, [string, string]> = {
  1: ['Mimez !', 'Pas un mot, pas un bruit. Que des gestes.'],
  2: ['Décrivez !', 'Parlez, mais sans le nom ni les trois mots interdits.'],
  3: ['Un seul mot !', 'Un mot, un seul. Ils sont déjà tous passés : souvenez-vous.'],
};

export function TroisManchesHost({ publicState, now }: HostViewProps) {
  const pub = publicState as TroisManchesPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const trouves = pub?.trouves.length ?? 0;
  useEffect(() => {
    if (phase === 'jeu' && trouves > 0) play('win');
  }, [phase, trouves]);
  useEffect(() => {
    if (phase === 'recap') play('start');
  }, [phase]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On bat les cartes…" />;
  const [titre, regle] = REGLES[pub.manche]!;
  const dernier = pub.trouves[pub.trouves.length - 1];
  return (
    <section className={`game-host tl db mj is-${pub.phase}`}>
      <p className="tl-etape">
        🎭 Manche {pub.manche} / 3 · {titre} · {pub.restant} / {pub.total} à trouver
      </p>
      {phase === 'regle' && (
        <div className="fst-panneau">
          <h2 className="tl-titre">{titre}</h2>
          <p className="tl-grand">{regle}</p>
        </div>
      )}
      {phase === 'annonce' && (
        <div className="fst-panneau">
          <Avatar name={pub.acteur!} size="lg" />
          <h2 className="tl-titre">À {pub.acteur} !</h2>
          <p className="tl-grand">
            {pub.equipe !== null ? `${EQUIPES[pub.equipe]} devinent. ` : 'Tout le monde devine. '}
            {pub.acteur} appuie quand tout le monde est prêt.
          </p>
        </div>
      )}
      {phase === 'jeu' && (
        <div className="mj-duel">
          <div className="mj-auteur">
            <Avatar name={pub.acteur!} size="lg" />
            <span>{pub.acteur}</span>
          </div>
          <Cadran remaining={remaining} total={pub.durationMs} />
          <div className="mj-compteur">
            <strong>{pub.trouves.length}</strong>
            <span>trouvé{pub.trouves.length > 1 ? 's' : ''}</span>
          </div>
          <p key={trouves} className="tl-grand mj-dernier">
            {dernier ? `✔ ${dernier.nom}${dernier.par ? ` (${dernier.par})` : ''}` : regle}
          </p>
        </div>
      )}
      {phase === 'recap' && (
        <div className="fst-panneau">
          <h2 className="tl-titre">
            {pub.trouves.length === 0
              ? 'Zéro pointé'
              : `${pub.trouves.length} trouvé${pub.trouves.length > 1 ? 's' : ''}`}
          </h2>
          <p className="tl-grand">{pub.trouves.map((t) => t.nom).join(' · ') || `Merci quand même, ${pub.acteur}.`}</p>
        </div>
      )}
      <Equipes equipes={pub.equipes} active={pub.equipe} />
    </section>
  );
}
