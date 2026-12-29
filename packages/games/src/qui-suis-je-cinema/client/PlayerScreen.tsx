import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import { PRIX_INDICE, type QuiSuisJePrivate, type QuiSuisJePublic } from '../module.js';

export function QuiSuisJePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as QuiSuisJePublic | undefined;
  const me = playerState as QuiSuisJePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ready' || pub.phase === 'casting')
    return <Patience icone="🎭" titre="Casting en cours" texte="Vous allez devenir quelqu’un d’autre." />;
  if (pub.phase === 'revelation')
    return <Patience icone="🕶️" titre="Regardez la TV" texte={`${me.points} points pour vous.`} />;

  if (me.aMoi) {
    if (pub.phase === 'annonce')
      return <Patience icone="🎤" titre="À vous !" texte="Préparez vos questions. On vous répondra oui ou non." />;
    if (pub.phase === 'trouve')
      return <Patience icone="🏆" titre="C’est bien vous" texte={`${me.points} points au total.`} />;
    return (
      <section className="player-game fade-in tl-phone">
        <h2>Qui suis-je ?</h2>
        <TimerBar remaining={remaining} total={pub.durationMs} />
        {me.photo && (
          <div className="qs-photo">
            <img
              src={adresseMedia(me.photo.id)}
              alt="Votre photo, floue"
              style={{ filter: `blur(${me.photo.flou}px)` }}
            />
          </div>
        )}
        {me.indice && <p className="tl-secret">Indice : {me.indice}</p>}
        <form
          className="qs-essai"
          onSubmit={(e) => {
            e.preventDefault();
            void envoyer('essai', { texte }).then((bon) => bon && setTexte(''));
          }}
        >
          <input
            value={texte}
            maxLength={60}
            placeholder="Je suis…"
            aria-label="Votre réponse"
            autoComplete="off"
            onChange={(e) => setTexte(e.target.value)}
          />
          <button type="submit" className="tl-gros" disabled={busy || texte.trim().length < 2}>
            C’est moi ! ({me.essais} essai{me.essais > 1 ? 's' : ''})
          </button>
        </form>
        <Erreur texte={error} />
        {!me.indicePris && (
          <button type="button" className="btn" disabled={busy} onClick={() => void envoyer('indice')}>
            Mon seul indice (−{PRIX_INDICE} points)
          </button>
        )}
        <button type="button" className="link-btn" disabled={busy} onClick={() => void envoyer('passer')}>
          Finir mon tour
        </button>
      </section>
    );
  }

  const cible = me.autres.find((a) => a.enCours);
  return (
    <section className="player-game fade-in tl-phone">
      <p className="muted">{pub.actif} est…</p>
      <h2 className="qs-identite">{cible?.identite}</h2>
      {pub.phase === 'questions' && (
        <>
          {me.menteur && <p className="tl-secret">Vous êtes le menteur : répondez le contraire de la vérité.</p>}
          <div className="qs-reponses" role="group" aria-label="Votre réponse">
            {(
              [
                ['oui', 'Oui'],
                ['bof', 'Ça dépend'],
                ['non', 'Non'],
              ] as const
            ).map(([rep, titre]) => (
              <button
                key={rep}
                type="button"
                className={`tl-gros is-${rep}`}
                aria-pressed={me.reponse === rep}
                disabled={busy}
                onClick={() => void envoyer('reponse', { rep })}
              >
                {titre}
              </button>
            ))}
          </div>
          <p className="muted small">
            {me.reponse ? 'Noté. On attend les autres.' : 'Écoutez la question, puis répondez. Sans rien dire d’autre.'}
          </p>
        </>
      )}
      <Erreur texte={error} />
      <details className="qs-autres">
        <summary>Qui est qui</summary>
        <ul>
          {me.autres.map((a) => (
            <li key={a.name}>
              {a.name} : <strong>{a.identite}</strong>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
