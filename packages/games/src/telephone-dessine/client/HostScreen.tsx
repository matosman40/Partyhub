import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { CroquisVue } from '../../client/croquis.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { TelephonePublic } from '../module.js';

const CONSIGNES: Partial<Record<TelephonePublic['phase'], [string, string]>> = {
  ecrire: ['Écrivez une phrase', 'La plus tordue possible. Votre voisin devra la dessiner.'],
  dessiner: ['Dessinez !', 'Votre téléphone vous dit quoi. Sans lettres ni chiffres.'],
  deviner: ['Devinez', 'Que représente cette horreur ? Écrivez-le.'],
};

export function TelephoneHost({ publicState, now }: HostViewProps) {
  const pub = publicState as TelephonePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const page = pub?.carnet?.page;
  useEffect(() => {
    if (phase === 'lecture') play('card');
    if (phase === 'bilan') play('applaudir');
  }, [phase, page]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On taille les crayons…" />;

  const consigne = CONSIGNES[pub.phase];
  if (consigne) {
    return (
      <section className="game-host tl db mj">
        <p className="tl-etape">
          ✏️ Page {pub.etape} / {pub.etapes}
          {pub.manches > 1 ? ` · Manche ${pub.manche} / ${pub.manches}` : ''}
        </p>
        <div className="fst-panneau">
          <h2 className="tl-titre">{consigne[0]}</h2>
          <p className="tl-grand">{consigne[1]}</p>
        </div>
        <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
      </section>
    );
  }

  const carnet = pub.carnet!;
  const p = carnet.pages[carnet.page];
  return (
    <section className={`game-host tl db mj is-${pub.phase}`}>
      <p className="tl-etape">
        📖 Le carnet de {carnet.proprietaire} · {carnet.numero} / {carnet.total}
      </p>
      {pub.phase === 'lecture' && p ? (
        <div key={carnet.page} className="mj-page">
          <p className="mj-auteur">
            <Avatar name={p.auteur} size="lg" />
            <span>
              {p.auteur} {p.dessin ? 'a dessiné' : carnet.page === 0 ? 'a écrit' : 'a deviné'}
            </span>
          </p>
          {p.dessin ? (
            <CroquisVue traits={p.dessin} anime label={`Dessin de ${p.auteur}`} />
          ) : (
            <h2 className="tl-titre mj-phrase">« {p.texte} »</h2>
          )}
        </div>
      ) : (
        <>
          <ol className="mj-carnet">
            {carnet.pages.map((x, i) => (
              <li key={i} className={carnet.gagnantes.includes(i) ? 'is-gagnante' : undefined}>
                {x.dessin ? (
                  <CroquisVue traits={x.dessin} label={`Dessin de ${x.auteur}`} />
                ) : (
                  <p className="mj-feuille">« {x.texte} »</p>
                )}
                <strong>
                  {i + 1}. {x.auteur}
                  {carnet.voix[i] ? ` · ${carnet.voix[i]} ⭐` : ''}
                </strong>
              </li>
            ))}
          </ol>
          {pub.phase === 'vote' ? (
            <EnCours
              remaining={remaining}
              total={pub.durationMs}
              texte={`La page la plus drôle ? ${pub.votants} / ${pub.joueurs} votes`}
            />
          ) : (
            <p className="db-pied tl-grand">
              {carnet.miracle ? 'Miracle : la phrase est arrivée intacte !' : 'Voilà comment naissent les rumeurs.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
