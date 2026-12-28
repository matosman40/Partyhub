import { Objet } from '../../client/Objet.js';
import { useState } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import { Countdown, FinalScreen, WaitingScreen } from '../../client/ui.js';
import type { DignitePrivate, DignitePublic } from './types.js';

const PRIX = [100, 200, 300, 400, 500];

export function DignitePlayer({ publicState, playerState, now, send }: PlayerViewProps) {
  const pub = publicState as DignitePublic | undefined;
  const me = playerState as DignitePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Installez-vous" text="Le massacre commence sur la TV." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;

  async function act(type: string, payload: unknown = {}) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await send(type, payload);
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Refusé');
  }
  return (
    <section className="player-game fade-in mdr-phone dt-phone" key={`${pub.manche}-${pub.phase}`}>
      {pub.phase !== 'annonce' && (
        <div className="round-info">
          <span aria-hidden="true">
            <Objet e={pub.icon} />
          </span>{' '}
          {pub.title}
          {pub.phase !== 'revele' && (
            <>
              {' '}
              · <Countdown remaining={remaining} />
            </>
          )}
        </div>
      )}
      <Etape pub={pub} me={me} busy={busy} act={act} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

interface EtapeProps {
  pub: DignitePublic;
  me: DignitePrivate;
  busy: boolean;
  act: (type: string, payload?: unknown) => Promise<void>;
}

function Etape({ pub, me, busy, act }: EtapeProps) {
  const name = pub.sujet?.name ?? '';
  const boutons = (list: Array<[string, string]>, mine: string | null, type = 'choix') => (
    <div className="mdr-choices">
      {list.map(([value, label]) => (
        <button
          key={value}
          type="button"
          className={mine === value ? 'is-mine' : undefined}
          aria-pressed={mine === value}
          disabled={busy || (mine !== null && type !== 'secret')}
          onClick={() => void act(type, { choix: value })}
        >
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
  const fait = <p className="notice">C’est noté ✔ Regardez la TV.</p>;

  if (pub.phase === 'annonce') {
    return (
      <>
        <p className="mdr-phone-icon" aria-hidden="true">
          <Objet e={pub.icon} />
        </p>
        <h2>{pub.title}</h2>
        <p>{pub.rule}</p>
      </>
    );
  }

  if (pub.phase === 'revele') {
    return (
      <>
        <h2 className="question-small">{pub.verdict}</h2>
        <p className="big">{me.gain > 0 ? `+${me.gain} points` : 'Rien pour vous'}</p>
      </>
    );
  }

  if (pub.phase === 'scene') {
    if (!me.jeSuisSujet) {
      return (
        <>
          <h2 className="question-small">{pub.prompt}</h2>
          <p>{pub.epreuve === 'mytho' ? `Écoutez ${name}, et cherchez la faille.` : `${name} y passe. Profitez.`}</p>
        </>
      );
    }
    const pret = pub.epreuve !== 'mytho' || me.reponse !== null;
    return (
      <>
        <h2 className="question-small">{pub.prompt}</h2>
        {pub.epreuve === 'mytho' ? (
          <>
            <p>En secret, votre histoire est…</p>
            {boutons(
              [
                ['vrai', '😇 Vraie'],
                ['mytho', '🤥 Inventée'],
              ],
              me.reponse,
              'secret',
            )}
            {pret && <p>Racontez-la à voix haute, puis laissez-les juger.</p>}
          </>
        ) : (
          <p>Vous étiez le moins cher : {pub.prix} points si le public valide.</p>
        )}
        <button type="button" className="btn primary big" disabled={busy || !pret} onClick={() => void act('fini')}>
          C’est fait
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void act('refus')}>
          Je me dégonfle
        </button>
      </>
    );
  }

  if (pub.phase === 'vote') {
    if (pub.epreuve === 'vanne') {
      if (!me.jeSuisSujet) return <p className="big">{name} choisit sa vacherie préférée…</p>;
      return (
        <>
          <h2 className="question-small">Laquelle fait le plus mal ?</h2>
          {boutons(
            pub.options.map((o) => [o.id, o.text]),
            me.vote,
          )}
        </>
      );
    }
    if (me.jeSuisSujet) return <p className="big">On vous juge. Souriez.</p>;
    return (
      <>
        <h2 className="question-small">{pub.epreuve === 'mytho' ? `L’histoire de ${name} ?` : `${name} l’a fait ?`}</h2>
        {boutons(
          pub.epreuve === 'mytho'
            ? [
                ['vrai', '😇 Vraie'],
                ['mytho', '🤥 Mytho'],
              ]
            : [
                ['oui', '👍 Validé'],
                ['non', '👎 Remboursez'],
              ],
          me.vote,
        )}
        {me.vote !== null && fait}
      </>
    );
  }

  // Répondre
  if (pub.epreuve === 'aveu') {
    if (me.reponse === null) {
      return (
        <>
          <h2 className="question-small">{pub.prompt}</h2>
          {boutons(
            [
              ['oui', 'Oui'],
              ['non', 'Non'],
              ['joker', '🤐 Joker'],
            ],
            null,
          )}
          <p className="muted small">Personne ne verra votre réponse. Seul le total s’affiche.</p>
        </>
      );
    }
    return (
      <>
        <h2 className="question-small">Combien de « oui » en tout, le vôtre compris ?</h2>
        <div className="zd-paris">
          {Array.from({ length: pub.joueurs + 1 }, (_, n) => (
            <button
              key={n}
              type="button"
              className={me.vote === String(n) ? 'is-mine' : undefined}
              aria-pressed={me.vote === String(n)}
              disabled={busy || me.vote !== null}
              onClick={() => void act('pari', { choix: String(n) })}
            >
              {n}
            </button>
          ))}
        </div>
        {me.vote !== null && fait}
      </>
    );
  }
  if (pub.epreuve === 'dos' && pub.choix) {
    return (
      <>
        <h2 className="question-small">{me.jeSuisSujet ? 'Vous préférez…' : `${name} préfère…`}</h2>
        {boutons(
          [
            ['a', pub.choix.a],
            ['b', pub.choix.b],
          ],
          me.reponse,
        )}
        {me.reponse !== null && fait}
      </>
    );
  }
  if (pub.epreuve === 'enchere') {
    return (
      <>
        <h2 className="question-small">{pub.prompt}</h2>
        <p>Vous le feriez pour…</p>
        {boutons([...PRIX.map((p): [string, string] => [String(p), `${p} points`]), ['non', '🙅 Jamais']], me.reponse)}
        {me.reponse !== null && fait}
      </>
    );
  }
  if (me.jeSuisSujet) return <p className="big">Vous êtes la cible. Respirez, ça va piquer.</p>;
  return (
    <>
      <h2 className="question-small">Achevez {name}</h2>
      {boutons(
        [...me.main.map((text, i): [string, string] => [String(i), text]), ['joker', '🕊️ Je m’abstiens']],
        me.reponse,
      )}
      {me.reponse !== null && fait}
    </>
  );
}
