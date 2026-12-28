import { Objet } from '../../client/Objet.js';
import { useContext, useEffect } from 'react';
import type { HostViewProps } from '../../client/types.js';
import { play, setMusicTension } from '../../client/audio.js';
import { PauseContext } from '../../client/hooks.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import { Patate } from './Patate.js';
import type { PatatePublic } from './types.js';

const TIC_MS = { 1: 1000, 2: 560, 3: 270 } as const;

export function PatateHost({ publicState }: HostViewProps) {
  const pub = publicState as PatatePublic | undefined;
  const paused = useContext(PauseContext);
  const phase = pub?.phase;
  const chaleur = pub?.chaleur ?? 1;
  // Le tic-tac s’emballe avec la chaleur : c’est le seul indice sur la mèche.
  useEffect(() => {
    if (phase !== 'jeu' || paused) return;
    const id = window.setInterval(() => play('tic'), TIC_MS[chaleur]);
    return () => window.clearInterval(id);
  }, [phase, chaleur, paused]);
  useEffect(() => {
    setMusicTension(phase === 'jeu' ? ((chaleur - 1) as 0 | 1 | 2) : 0);
    return () => setMusicTension(0);
  }, [phase, chaleur]);
  const journal = pub?.journal;
  useEffect(() => {
    if (journal) play('boing');
  }, [journal]);
  const gageFait = pub?.gageFait ?? null;
  useEffect(() => {
    if (gageFait !== null) play(gageFait ? 'applaudir' : 'trombone');
  }, [gageFait]);
  useEffect(() => {
    if (phase === 'boum') play('explode');
  }, [phase]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready' || !pub.proprio) return <WaitingScreen title="La patate chauffe…" />;

  return (
    <section className={`game-host tl pc is-${pub.phase} chaleur-${pub.chaleur}`}>
      <p className="tl-etape">
        <span aria-hidden="true">
          <Objet e={pub.icon} />
        </span>{' '}
        {pub.title} · {pub.manche} / {pub.total}
      </p>
      <div className="pc-scene">
        <Patate chaleur={pub.chaleur} boum={pub.phase === 'boum'} />
        <div className="pc-texte">
          {pub.phase === 'annonce' && (
            <>
              <h2 className="tl-titre">{pub.title}</h2>
              <p className="tl-grand">{pub.rule}</p>
            </>
          )}
          {pub.phase === 'prise' && (
            <>
              <h2 className="tl-titre">La patate, c’est le téléphone de {pub.proprio.name}</h2>
              <p className="tl-grand">Tout le monde à portée de main. {pub.proprio.name} allume la mèche.</p>
            </>
          )}
          {pub.phase === 'jeu' && pub.porteur && (
            <>
              <p className="pc-porteur" key={pub.prise}>
                <Avatar name={pub.porteur.name} size="lg" /> {pub.porteur.name}
              </p>
              <h2 className="pc-carte">{pub.carte}</h2>
              <p className="tl-grand">
                Ensuite : <strong>{pub.suivant}</strong>
              </p>
              <p className="pc-journal" role="status">
                {pub.journal}
              </p>
            </>
          )}
          {pub.phase === 'boum' && pub.porteur && (
            <>
              <h2 className="tl-titre">Boum ! {pub.porteur.name} a perdu</h2>
              <p className="pc-gage">
                {pub.gageFait === null
                  ? pub.gage
                  : pub.gageFait
                    ? 'Gage accompli. +50 points, honneur non remboursé.'
                    : 'Gage refusé. On s’en souviendra.'}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
