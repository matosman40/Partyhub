import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { Erreur, Patience, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar } from '../../client/ui.js';
import { NOMS_TRAITS } from '../affaires.js';
import type { EnquetePrivate, EnquetePublic } from '../module.js';
import { phraseTrait, TITRE_TRAIT } from './commun.js';

const ROLES = {
  coupable: ['Vous êtes le coupable', 'Mentez sur les traces trouvées, avec aplomb.'],
  complice: ['Vous êtes le complice', 'Protégez le coupable, sans vous faire remarquer.'],
  innocent: ['Vous êtes innocent', 'Dites la vérité, et cherchez qui ment.'],
} as const;

export function EnquetePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as EnquetePublic | undefined;
  const me = playerState as EnquetePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const { busy, error, envoyer } = useEnvoi(send);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (!me.role || !me.fiche)
    return <Patience icone="🚨" titre="Un crime a eu lieu" texte="Écoutez le commissaire. Et prenez un air surpris." />;
  if (pub.phase === 'verdict')
    return (
      <Patience
        icone={me.role === 'innocent' ? '⚖️' : pub.attrape ? '⛓️' : '🥂'}
        titre={ROLES[me.role][0]}
        texte={`${me.points} points pour vous.`}
      />
    );
  if (pub.phase === 'vote') {
    if (me.vote) return <Patience icone="🗳️" titre="A voté" texte="Regardez vos voisins : l’un d’eux transpire." />;
    return (
      <section className="player-game fade-in tl-phone">
        <h2>Qui est coupable ?</h2>
        <TimerBar remaining={remaining} total={pub.durationMs} />
        <div className="mj-choix">
          {me.suspects.map((x, i) => (
            <button
              key={x.name}
              type="button"
              className="btn"
              disabled={busy || x.moi}
              onClick={() => void envoyer('vote', { choix: i })}
            >
              <strong>{x.moi ? 'Vous' : x.name}</strong>
            </button>
          ))}
        </div>
        <Erreur texte={error} />
      </section>
    );
  }
  const [titre, consigne] = ROLES[me.role];
  return (
    <section className={`player-game fade-in tl-phone eq-tel is-${me.role}`}>
      <h2>{titre}</h2>
      <p>
        {consigne}
        {me.partenaire && ` ${me.role === 'coupable' ? 'Votre complice' : 'Le coupable'} : ${me.partenaire}.`}
      </p>
      <dl className="eq-fiche">
        {NOMS_TRAITS.map((t) => (
          <div key={t} className={me.trahis.includes(t) ? 'is-trahi' : undefined}>
            <dt>
              <Objet e={TITRE_TRAIT[t].e} /> {TITRE_TRAIT[t].nom}
            </dt>
            <dd>
              {me.fiche![t]}
              {me.trahis.includes(t) && <small>À cacher : c’est la trace trouvée</small>}
            </dd>
          </div>
        ))}
      </dl>
      {me.temoignages.length > 0 && (
        <>
          <h3>Ce que vous avez vu</h3>
          <ul className="eq-temoins">
            {me.temoignages.map((t) => (
              <li key={`${t.name}-${t.trait}`}>
                <strong>{t.name}</strong> {phraseTrait(t.trait, t.valeur)}
              </li>
            ))}
          </ul>
        </>
      )}
      {(pub.phase === 'fiche' || pub.phase === 'debat') && (
        <button type="button" className="btn" disabled={busy || me.pret} onClick={() => void envoyer('pret')}>
          {me.pret ? 'On attend les autres' : pub.phase === 'fiche' ? 'J’ai lu ma fiche' : 'On peut continuer'}
        </button>
      )}
      <Erreur texte={error} />
    </section>
  );
}
