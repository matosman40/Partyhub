import { Objet } from '../../client/Objet.js';
import { useEffect, useState } from 'react';
import type { HostViewProps } from '../../client/types.js';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Avatar, TimerBar, WaitingScreen } from '../../client/ui.js';
import { Faucheuse } from '../../mort-de-rire/client/Faucheuse.js';
import { jouerCri, NOM_EFFET } from './effets.js';
import type { EnvoiPublic, TourneePublic } from './types.js';

const PEINES: Record<string, string> = {
  attente: 'réfléchit…',
  gorgee: 'boit une gorgée 🍻',
  eau: 'boit de l’eau 💧',
  gage: 'prend le gage 🎭',
  passe: 'passe son tour 🕊️',
};

export function TourneeHost({ publicState, now }: HostViewProps) {
  const pub = publicState as TourneePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const son = pub?.phase === 'ecoute' ? pub.envois[pub.ecoute] : undefined;
  const go = pub?.feu?.go === true;

  useEffect(() => {
    if (son) return jouerCri(son.url, son.effet);
    return undefined;
  }, [son?.url, son?.effet]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (go) play('explode');
  }, [go]);

  if (!pub) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Le bar ouvre…" />;
  if (pub.phase === 'final') return <Final pub={pub} />;

  return (
    <section className="game-host mdr dt">
      {pub.balance && <Balance key={`${pub.manche}-${pub.balance.no}`} balance={pub.balance} />}
      <Scene pub={pub} remaining={remaining} son={son} />
      {pub.regle && (
        <p className="dt-regle">
          <span aria-hidden="true">📜</span> {pub.regle.text}
          <small>{pub.regle.reste > 0 ? ` encore ${pub.regle.reste + 1} manches` : ' dernière manche'}</small>
        </p>
      )}
    </section>
  );
}

function Balance({ balance }: { balance: NonNullable<TourneePublic['balance']> }) {
  useEffect(() => play('die'), []);
  return (
    <p className="dt-balance" role="status">
      {balance.par} balance {balance.qui} : règle oubliée, ça se paie !
    </p>
  );
}

function Head({ pub }: { pub: TourneePublic }) {
  return (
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
  );
}

function Scene({ pub, remaining, son }: { pub: TourneePublic; remaining: number; son: EnvoiPublic | undefined }) {
  const attente = pub.pending.length > 0 && <p className="mdr-pending">On attend : {pub.pending.join(', ')}</p>;
  const barre = <TimerBar remaining={remaining} total={pub.durationMs} />;

  if (pub.phase === 'couples') {
    return (
      <>
        <div className="mdr-speech-row">
          <Faucheuse talking />
          <p className="mdr-bubble">{pub.line}</p>
        </div>
        <h2 className="mdr-prompt">Répondez sur votre téléphone</h2>
        {barre}
        {attente}
      </>
    );
  }
  if (pub.phase === 'annonce') {
    return (
      <div className="mdr-intro dt-intro" key={pub.manche}>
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
    );
  }
  if (pub.phase === 'jeu') {
    if (pub.feu) {
      return (
        <>
          <Head pub={pub} />
          <p className={`dt-feu ${pub.feu.go ? 'is-go' : ''}`} key={pub.feu.mot} role="status">
            {pub.feu.mot}
          </p>
          <p className="mdr-rule">Seul « TRINQUEZ ! » compte.</p>
        </>
      );
    }
    return (
      <>
        <Head pub={pub} />
        {pub.photo ? <img className="dt-vedette" src={pub.photo} alt="Photo prise pendant la soirée" /> : null}
        <h2 className="mdr-prompt">{pub.kind === 'legende' ? 'Quelle est la pire légende ?' : pub.prompt}</h2>
        {pub.kind === 'concours' && (
          <p className="mdr-rule">Dans votre galerie, ou en cherchant sur internet depuis le téléphone.</p>
        )}
        {barre}
        {attente}
      </>
    );
  }
  if (pub.phase === 'ecoute' && son) {
    return (
      <>
        <Head pub={pub} />
        <h2 className="mdr-prompt">{pub.prompt}</h2>
        <p className="dt-cri" key={son.id}>
          <span className="dt-numero">{son.id}</span> {NOM_EFFET[son.effet]}
          <span className="dt-ondes" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        </p>
      </>
    );
  }
  if (pub.phase === 'vote' || ((pub.phase === 'revele' || pub.phase === 'designe') && pub.envois.length > 0)) {
    return (
      <>
        <Head pub={pub} />
        <h2 className="mdr-prompt">{pub.phase === 'vote' ? pub.prompt : pub.verdict}</h2>
        {pub.photo && <img className="dt-vedette is-small" src={pub.photo} alt="Photo prise pendant la soirée" />}
        <Envois pub={pub} />
        {pub.phase === 'vote' && barre}
        {pub.phase === 'vote' && attente}
        {pub.phase === 'designe' && <p className="mdr-rule">{pub.gagnant} choisit qui va payer…</p>}
      </>
    );
  }
  if (pub.phase === 'revele') {
    return (
      <>
        <Head pub={pub} />
        {pub.prompt && <p className="mdr-rule">{pub.prompt}</p>}
        <h2 className="mdr-prompt dt-verdict">{pub.verdict}</h2>
        {pub.temps.length > 0 && (
          <ol className="dt-temps">
            {pub.temps.map((t) => (
              <li key={t.name}>
                {t.name} : {t.ms === null ? 'trop tôt' : `${(t.ms / 1000).toFixed(2).replace('.', ',')} s`}
              </li>
            ))}
          </ol>
        )}
        <div className="dt-faces">
          {pub.peines.map((p) => (
            <span key={p.name}>
              <Avatar name={p.name} size="lg" />
              {p.name}
            </span>
          ))}
        </div>
      </>
    );
  }
  // peine et sanction
  return (
    <>
      <h2 className="mdr-prompt">{pub.phase === 'peine' ? 'Gorgée, gage… ou pitié ?' : 'La sentence'}</h2>
      <ul className="dt-peines">
        {pub.peines.map((p) => (
          <li key={p.name} className={`is-${p.choix}`}>
            <Avatar name={p.name} size="lg" />
            <strong>{p.name}</strong>{' '}
            {pub.phase === 'sanction' && p.choix === 'attente' ? PEINES.passe : PEINES[p.choix]}
            {p.gage && <p className="mdr-gage-text">{p.gage}</p>}
          </li>
        ))}
      </ul>
      {pub.phase === 'peine' && barre}
    </>
  );
}

function Envois({ pub }: { pub: TourneePublic }) {
  return (
    <ul className={`dt-envois n${Math.min(pub.envois.length, 5)}`}>
      {pub.envois.map((e) => (
        <li key={e.id} className={e.gagnant ? 'is-best' : undefined}>
          <span className="dt-numero">{e.id}</span>
          {e.url && pub.kind !== 'son' && <img src={e.url} alt={`Image ${e.id}`} />}
          {e.texte && <p className="mdr-answer">{e.texte}</p>}
          {pub.kind === 'son' && <p className="mdr-answer">Cri {NOM_EFFET[e.effet]}</p>}
          {e.auteur && (
            <p className="mdr-by">
              {e.auteur}
              {(e.votes ?? 0) > 0 && ` · ${e.votes} vote${e.votes! > 1 ? 's' : ''}`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Fin de partie : le mot de la Faucheuse, le classement, et l’album qui défile. */
function Final({ pub }: { pub: TourneePublic }) {
  const [index, setIndex] = useState(0);
  const count = pub.album.length;
  useEffect(() => {
    if (count < 2) return undefined;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), 4500);
    return () => window.clearInterval(id);
  }, [count]);
  const photo = pub.album[index];
  return (
    <section className="game-host mdr mdr-final dt">
      <div className="mdr-speech-row">
        <Faucheuse talking />
        <p className="mdr-bubble">{pub.line}</p>
      </div>
      <div className="dt-final">
        {photo && (
          <figure key={photo.url}>
            <img src={photo.url} alt={`Photo de ${photo.auteur}`} />
            <figcaption>
              {photo.titre} · {photo.auteur}
            </figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}
