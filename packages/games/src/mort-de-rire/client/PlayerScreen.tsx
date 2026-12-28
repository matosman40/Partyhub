import { Objet } from '../../client/Objet.js';
import { useState } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import { Avatar, Countdown, FinalScreen, WaitingScreen } from '../../client/ui.js';
import { ANSWER_MAX } from '../limits.js';
import type { MortPrivate, MortPublic } from './types.js';

export function MortPlayer({ publicState, playerState, playerId, now, send }: PlayerViewProps) {
  const pub = publicState as MortPublic | undefined;
  const me = playerState as MortPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ready') {
    return <WaitingScreen title="Encore vivant ?" text="La partie va commencer sur l’écran principal." />;
  }

  const head = (
    <div className="round-info">
      <Objet e={pub.icon} /> {pub.title}
      {(pub.phase === 'write' || pub.phase === 'vote') && (
        <>
          {' '}
          · <Countdown remaining={remaining} />
        </>
      )}
    </div>
  );

  if (pub.phase === 'intro') {
    return (
      <section className="player-game fade-in mdr-phone">
        <p className="mdr-phone-icon" aria-hidden="true">
          <Objet e={pub.icon} />
        </p>
        <h2>{pub.title}</h2>
        <p>{pub.rule}</p>
      </section>
    );
  }

  if (pub.phase === 'write') {
    return (
      <section className="player-game fade-in mdr-phone">
        {head}
        {me.answer === null ? (
          <Write key={me.prompt ?? ''} prompt={me.prompt ?? ''} bluff={pub.kind === 'bluff'} send={send} />
        ) : (
          <>
            <p className="mdr-sent">« {me.answer} »</p>
            <p className="notice">Envoyé ✔ · On attend les autres.</p>
          </>
        )}
      </section>
    );
  }

  if (pub.phase === 'eclair') {
    if (!me.eclair || me.eclair.elimine) {
      return (
        <section className="player-game fade-in mdr-phone">
          {head}
          <p className="big">{me.eclair ? 'Trop tôt. Éliminé.' : 'Épreuve éclair !'}</p>
          <p className="muted">Regardez la TV.</p>
        </section>
      );
    }
    return (
      <section className="player-game fade-in mdr-phone">
        <p>Égalité ! Appuyez quand la TV dit « MOUREZ ! ».</p>
        <button type="button" className="dt-buzz" onPointerDown={() => void send('eclair', {})}>
          Appuyer
        </button>
      </section>
    );
  }

  if (pub.phase === 'vote') {
    if (!me.canVote) {
      return (
        <section className="player-game fade-in mdr-phone">
          {head}
          <p className="big">C’est votre duel</p>
          <p className="muted">Gardez un visage neutre pendant que les autres votent.</p>
        </section>
      );
    }
    const choices =
      pub.kind === 'accusation'
        ? pub.candidates.map((c) => ({ id: c.id, text: c.id === playerId ? `${c.name} (vous)` : c.name, who: c.name }))
        : pub.options.map((o) => ({ id: o.id, text: o.text, who: null }));
    return (
      <section className="player-game fade-in mdr-phone">
        {head}
        <h2 className="question-small">{pub.prompt}</h2>
        <Vote
          key={`${pub.number}-${pub.duel?.index ?? 0}`}
          choices={choices}
          own={me.ownOption}
          mine={me.myVote}
          send={send}
        />
      </section>
    );
  }

  if (pub.phase === 'bilan') {
    return (
      <section className="player-game fade-in mdr-phone">
        {me.gage ? (
          <div className="mdr-gage">
            <p className="mdr-gage-title">Vous êtes dernier : gage !</p>
            <p className="mdr-gage-text">{me.gage}</p>
          </div>
        ) : (
          <p className="big">{me.rank === 1 ? 'En tête. Profitez-en.' : `${me.rank ?? '?'}ᵉ, toujours en vie`}</p>
        )}
        <p>{me.points} points</p>
      </section>
    );
  }

  const gained = me.gained ?? 0;
  return (
    <section className="player-game fade-in mdr-phone">
      {head}
      <p className={`verdict ${gained > 0 ? 'ok' : 'ko'}`}>{gained > 0 ? 'Ça rapporte !' : 'Rien. Le néant.'}</p>
      {gained > 0 && <p className="big-number">+{gained}</p>}
      <p>Total : {me.points} points</p>
    </section>
  );
}

function Write({ prompt, bluff, send }: { prompt: string; bluff: boolean; send: PlayerViewProps['send'] }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    const res = await send('write', { text: text.trim() });
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Réponse refusée');
  }

  return (
    <form
      className="mdr-write"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label>
        <span className="question-small">{prompt}</span>
        <textarea
          rows={2}
          value={text}
          maxLength={ANSWER_MAX}
          placeholder={bluff ? 'Votre mensonge' : 'Votre pire réponse'}
          onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))}
        />
      </label>
      <p className="muted small">
        {text.length} / {ANSWER_MAX}
      </p>
      <button type="submit" className="btn primary big" disabled={busy || !text.trim()}>
        {busy ? 'Envoi…' : 'Envoyer'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function Vote({
  choices,
  own,
  mine,
  send,
}: {
  choices: Array<{ id: string; text: string; who: string | null }>;
  own: string | null;
  mine: string | null;
  send: PlayerViewProps['send'];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(choice: string) {
    if (busy || mine) return;
    setBusy(true);
    setError(null);
    const res = await send('vote', { choice });
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Vote refusé');
  }

  return (
    <>
      <div className="mdr-choices">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            className={mine === c.id ? 'is-mine' : undefined}
            disabled={busy || mine !== null || c.id === own}
            onClick={() => void choose(c.id)}
          >
            {c.who && <Avatar name={c.who} />}
            <span>{c.text}</span>
            {c.id === own && <small>la vôtre</small>}
          </button>
        ))}
      </div>
      {mine && <p className="notice">Vote enregistré ✔</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
