import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { EQUIPES, Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import type { TroisManchesPrivate, TroisManchesPublic } from '../module.js';
import { REGLES } from './HostScreen.js';

export function TroisManchesPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as TroisManchesPublic | undefined;
  const me = playerState as TroisManchesPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Révisez vos célébrités." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (me.acteur) return <Acteur pub={pub} me={me} send={send} secondes={Math.ceil(remaining / 1000)} />;
  if (pub.phase === 'jeu') {
    const joue = me.equipe === null || me.equipe === pub.equipe;
    return joue ? (
      <Patience icone="🗣️" titre={`Devinez ${pub.acteur} !`} texte="Criez votre réponse. Fort." />
    ) : (
      <Patience icone="🕵️" titre="Surveillez-les" texte={`${REGLES[pub.manche]![1]} Dénoncez toute triche.`} />
    );
  }
  const equipe = me.equipe !== null ? `Vous êtes avec ${EQUIPES[me.equipe]!.toLowerCase()}. ` : '';
  return (
    <Patience
      icone="🎭"
      titre={REGLES[pub.manche]?.[0] ?? 'Regardez la TV'}
      texte={`${equipe}${me.points} points pour vous.`}
    />
  );
}

function Acteur({
  pub,
  me,
  send,
  secondes,
}: {
  pub: TroisManchesPublic;
  me: TroisManchesPrivate;
  send: Send;
  secondes: number;
}) {
  const { busy, error, envoyer } = useEnvoi(send);
  const [titre, regle] = REGLES[pub.manche]!;
  if (pub.phase === 'annonce') {
    return (
      <section className="player-game fade-in tl-phone">
        <h2>C’est à vous</h2>
        <p>
          <strong>{titre}</strong> {regle}
        </p>
        <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('pret')}>
          C’est parti
        </button>
        <Erreur texte={error} />
      </section>
    );
  }
  if (!me.carte) return null;
  return (
    <section className="player-game tl-phone">
      <p className="tl-carte-tete">
        <strong>{titre}</strong> · {secondes} s
      </p>
      <p className="tl-mot">{me.carte.nom}</p>
      {me.carte.interdits.length > 0 && (
        <p className="mj-interdits">
          Interdit : <strong>{me.carte.interdits.join(', ')}</strong>
        </p>
      )}
      {me.autres.length > 0 ? (
        <>
          <p>Qui a trouvé ?</p>
          <div className="mj-choix">
            {me.autres.map((a) => (
              <button
                key={a.id}
                type="button"
                className="btn big primary"
                disabled={busy}
                onClick={() => void envoyer('trouve', { par: a.id })}
              >
                {a.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('trouve')}>
          Trouvé !
        </button>
      )}
      <div className="tl-deux">
        <button
          type="button"
          className="btn big"
          disabled={busy || pub.restant < 2}
          onClick={() => void envoyer('passer')}
        >
          Passer
        </button>
        {pub.manche === 1 && (
          <button
            type="button"
            className="btn big"
            disabled={busy || me.jokers === 0}
            onClick={() => void envoyer('joker')}
          >
            Connais pas · 🃏 {me.jokers}
          </button>
        )}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
