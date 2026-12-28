import { Objet } from '../../client/Objet.js';
import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import type { HostViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import { Avatar, TimerBar, WaitingScreen } from '../../client/ui.js';
import { Faucheuse } from '../../mort-de-rire/client/Faucheuse.js';
import type { DignitePublic } from './types.js';

/** Titres de fin, du premier au dernier : plus on a de points, moins il reste d’honneur. */
function titre(rank: number, last: number): string {
  if (rank === 1) return 'Zéro dignité, avec les félicitations du jury';
  if (rank >= last) return 'Encore un peu d’honneur. Quelle déception';
  return rank === 2 ? 'Irrécupérable, mais appliqué' : 'Gênant, sans plus';
}

export function DigniteHost({ publicState, now }: HostViewProps) {
  const pub = publicState as DignitePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const revele = pub?.phase === 'revele';
  const epreuve = pub?.epreuve;
  const rien = pub?.gains.length === 0;
  useEffect(() => {
    if (!revele) return;
    if (rien) play('trombone');
    else if (epreuve === 'vanne' || epreuve === 'enchere') play('applaudir');
    else if (epreuve === 'aveu') play('prout');
    else play('tada');
  }, [revele, epreuve, rien]);
  if (!pub) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Laissez votre honneur au vestiaire…" />;
  if (pub.phase === 'final') return <Final pub={pub} />;
  if (pub.phase === 'annonce') {
    return (
      <section className="game-host mdr">
        <div className="mdr-intro" key={pub.manche}>
          <Faucheuse talking className="is-big" />
          <div>
            <p className="mdr-bubble">{pub.line}</p>
            <h2 className="mdr-title">
              <span aria-hidden="true">
                <Objet e={pub.icon} />
              </span>{' '}
              {pub.title}
            </h2>
            <p className="mdr-rule">{pub.rule}</p>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="game-host mdr">
      <p className="mdr-step">
        <span aria-hidden="true">
          <Objet e={pub.icon} />
        </span>{' '}
        {pub.title}
        <small>
          {' '}
          · {pub.manche} / {pub.total}
        </small>
      </p>
      {pub.phase === 'revele' ? <Revele pub={pub} /> : <Epreuve pub={pub} remaining={remaining} />}
    </section>
  );
}

function Epreuve({ pub, remaining }: { pub: DignitePublic; remaining: number }) {
  const name = pub.sujet?.name ?? '';
  return (
    <>
      {pub.sujet && (
        <p className="zd-sujet">
          <Avatar name={name} size="lg" /> {name}
          {pub.prix !== null && <strong> · {pub.prix} points</strong>}
        </p>
      )}
      <h2 className="mdr-prompt">{pub.prompt}</h2>
      {pub.choix && <Dilemme choix={pub.choix} gagnante={null} />}
      {pub.options.length > 0 && <Vannes pub={pub} />}
      <p className="mdr-rule">{consigne(pub, name)}</p>
      <TimerBar remaining={remaining} total={pub.durationMs} />
      {pub.phase !== 'scene' && pub.pending.length > 0 && (
        <p className="mdr-pending">On attend : {pub.pending.join(', ')}</p>
      )}
    </>
  );
}

function consigne(pub: DignitePublic, name: string): string {
  if (pub.phase === 'scene')
    return pub.epreuve === 'mytho'
      ? `${name} raconte, à voix haute. Vrai ou inventé ? Cherchez la faille.`
      : `${name}, c’est à vous. Le public jugera.`;
  if (pub.phase === 'vote') {
    if (pub.epreuve === 'vanne') return `${name} élit la meilleure vacherie.`;
    return pub.epreuve === 'mytho' ? 'Vrai ou mytho ? Votez.' : `${name} a-t-il mérité ses points ? Votez.`;
  }
  if (pub.epreuve === 'aveu') return 'Répondez en secret, puis pariez sur le nombre de « oui ».';
  if (pub.epreuve === 'dos') return `${name} choisit en secret. Les autres devinent.`;
  if (pub.epreuve === 'enchere') return 'Votre prix ? Le moins cher y passe.';
  return 'Choisissez votre arme sur le téléphone.';
}

function Dilemme({ choix, gagnante }: { choix: { a: string; b: string }; gagnante: string | null }) {
  return (
    <ul className="mdr-options n2">
      {(['a', 'b'] as const).map((id) => (
        <li key={id} className={gagnante === id ? 'is-best' : gagnante ? 'is-other' : undefined}>
          <p className="mdr-answer">{choix[id]}</p>
        </li>
      ))}
    </ul>
  );
}

function Vannes({ pub }: { pub: DignitePublic }) {
  return (
    <ul className={`mdr-options n${Math.min(pub.options.length, 5)}`}>
      {pub.options.map((o) => (
        <li key={o.id} className={o.gagnante ? 'is-best' : undefined}>
          <p className="mdr-answer">{o.text}</p>
          {o.auteur && <p className="mdr-by">{o.auteur}</p>}
        </li>
      ))}
    </ul>
  );
}

function Revele({ pub }: { pub: DignitePublic }) {
  return (
    <>
      {pub.epreuve !== 'dos' && pub.epreuve !== 'vanne' && <p className="mdr-rule">{pub.prompt}</p>}
      <h2 className="mdr-prompt">{pub.epreuve === 'dos' && pub.gagnante ? pub.prompt : pub.verdict}</h2>
      {pub.choix && pub.gagnante && <Dilemme choix={pub.choix} gagnante={pub.gagnante} />}
      {pub.options.length > 0 && <Vannes pub={pub} />}
      {pub.gains.length > 0 && (
        <ul className="zd-gains" aria-label="Points gagnés">
          {pub.gains.map((g) => (
            <li key={g.name}>
              <Avatar name={g.name} /> {g.name} <strong>+{g.points}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Final({ pub }: { pub: DignitePublic }) {
  const last = Math.max(...pub.ranking.map((e) => e.rank));
  return (
    <section className="game-host mdr mdr-final">
      <div className="mdr-speech-row">
        <Faucheuse talking />
        <p className="mdr-bubble">{pub.line}</p>
      </div>
      <ol className="mdr-verdict">
        {pub.ranking.map((e) => (
          <li key={e.playerId} className={e.rank === 1 ? 'is-guilty' : undefined}>
            <Avatar name={e.name} /> <strong>{e.name}</strong> {titre(e.rank, last)}
            <small>{e.points} points</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
