import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, TimerBar, WaitingScreen } from '../../client/ui.js';
import { duree } from '../../outils/client/commun.js';
import { FICHES, JEUX_TABLE } from '../jeux.js';
import type { TablePublic } from '../module.js';

export function TableHost({ publicState, now }: HostViewProps) {
  const pub = publicState as TablePublic | undefined;
  const reste = useRemaining(pub?.endsAt || undefined, now);
  const [phase, etape, enCours] = [pub?.phase, pub?.etape, pub?.enCours];
  const chrono = pub?.jeu !== 'libre';
  useEffect(() => {
    if (phase === 'points' && chrono) play('buzz');
    if (phase === 'tableau') play('tada');
  }, [phase, chrono]);
  useEffect(() => {
    if (enCours) play('tic');
  }, [enCours, etape]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="Papier, crayon et cie" text="Sortez les stylos." />;
  const fiche = pub.jeu ? FICHES[pub.jeu] : null;

  return (
    <section className={`game-host tl db tb is-${pub.phase}`}>
      {fiche && (
        <p className="tl-etape">
          <Objet e={fiche.icone} /> {fiche.nom}, manche {pub.manche}
        </p>
      )}

      {pub.phase === 'menu' && (
        <>
          <h2 className="tl-titre">On joue à quoi ?</h2>
          <ul className="tb-menu">
            {JEUX_TABLE.map((j) => (
              <li key={j}>
                <Objet e={FICHES[j].icone} />
                <span>
                  <strong>{FICHES[j].nom}</strong>
                  <small>{FICHES[j].materiel}</small>
                </span>
              </li>
            ))}
          </ul>
          <p className="tl-grand">Choisissez sur un téléphone.</p>
        </>
      )}

      {pub.phase === 'manche' && fiche && (
        <>
          {pub.acteur ? (
            <h2 className="tb-acteur">
              <Avatar name={pub.acteur} /> {pub.acteur}
            </h2>
          ) : pub.jeu === 'cadavre' ? (
            <h2 className="pqt-phrase">{pub.enCours ? pub.details[pub.etape] : 'Prenez une feuille chacun'}</h2>
          ) : (
            <h2 className={pub.jeu === 'petit-bac' ? 'tb-lettre' : 'pqt-phrase'}>{pub.titre}</h2>
          )}
          {pub.jeu === 'petit-bac' && (
            <ol className="tb-categories">
              {pub.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ol>
          )}
          {pub.enCours ? (
            <>
              <p className={`tb-chrono ${reste < 10_000 ? 'is-urgent' : ''}`} role="timer">
                {duree(reste)}
              </p>
              <TimerBar remaining={reste} total={pub.dureeMs} />
              {pub.jeu === 'cadavre' && <p className="tl-grand">Écrivez, pliez, passez à gauche.</p>}
            </>
          ) : (
            <>
              <p className="tl-grand">{fiche.regle}</p>
              <p className="tb-materiel">
                Il vous faut : {fiche.materiel.toLocaleLowerCase('fr')}. Lancez le chrono depuis{' '}
                {pub.acteur ? 'son téléphone' : 'un téléphone'}.
              </p>
            </>
          )}
        </>
      )}

      {pub.phase === 'points' && fiche && (
        <>
          <h2 className="tl-titre">{pub.jeu === 'libre' ? 'À vous de jouer' : 'Stop ! On compte'}</h2>
          {pub.titre && (
            <p className="tl-grand">
              {pub.jeu === 'petit-bac' ? 'La lettre était ' : 'C’était : '}
              <strong>{pub.titre}</strong>
            </p>
          )}
          <p className="tb-materiel">{fiche.points}</p>
          <Lignes pub={pub} />
        </>
      )}

      {pub.phase === 'tableau' && (
        <ol className={`ou-scores ${pub.ranking.length > 6 ? 'is-serre' : ''}`}>
          {pub.ranking.map((x) => {
            const gain = pub.lignes.find((l) => l.id === x.playerId)?.gain ?? 0;
            return (
              <li
                key={x.playerId}
                className={x.rank === 1 && pub.ranking.some((e) => e.rank > 1) ? 'is-tete' : undefined}
              >
                <Avatar name={x.name} />
                <span>{x.name}</span>
                {gain !== 0 && <em>{gain > 0 ? `+${gain}` : `−${-gain}`}</em>}
                <strong>{x.points}</strong>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Points de la manche, à mesure qu’un téléphone les entre. */
function Lignes({ pub }: { pub: TablePublic }) {
  return (
    <ul className={`ou-scores ${pub.lignes.length > 6 ? 'is-serre' : ''}`}>
      {pub.lignes.map((l) => (
        <li key={l.id}>
          <Avatar name={l.nom} />
          <span>{l.nom}</span>
          <strong key={l.gain}>{l.gain > 0 ? `+${l.gain}` : l.gain < 0 ? `−${-l.gain}` : '0'}</strong>
        </li>
      ))}
    </ul>
  );
}
