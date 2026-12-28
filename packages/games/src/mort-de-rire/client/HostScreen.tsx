import { Objet } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import { Avatar, FinalHost, Ranking, TimerBar, WaitingScreen } from '../../client/ui.js';
import { Faucheuse } from './Faucheuse.js';
import type { MortPublic } from './types.js';

const votesLabel = (n: number) => `${n} vote${n > 1 ? 's' : ''}`;

export function MortHost({ publicState, now }: HostViewProps) {
  const pub = publicState as MortPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  if (!pub) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="La Faucheuse arrive…" />;
  if (pub.phase === 'final') {
    return (
      <section className="game-host mdr mdr-final">
        <div className="mdr-speech-row">
          <Faucheuse talking />
          <p className="mdr-bubble">{pub.line}</p>
        </div>
        <FinalHost ranking={pub.ranking} />
      </section>
    );
  }

  const head = (
    <p className="mdr-step">
      <span aria-hidden="true">
        <Objet e={pub.icon} />
      </span>{' '}
      {pub.title}
      {pub.kind !== 'bilan' && (
        <small>
          {' '}
          · épreuve {pub.number} / {pub.total}
          {pub.duel && pub.phase !== 'intro' && pub.phase !== 'write' && (
            <>
              {' '}
              · duel {pub.duel.index} / {pub.duel.total}
            </>
          )}
        </small>
      )}
    </p>
  );
  const waiting = pub.pending.length > 0 && <p className="mdr-pending">On attend : {pub.pending.join(', ')}</p>;

  if (pub.phase === 'intro') {
    return (
      <section className="game-host mdr mdr-intro" key={`i-${pub.number}`}>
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
      </section>
    );
  }

  if (pub.phase === 'bilan') {
    return (
      <section className="game-host mdr" key={`b-${pub.number}`}>
        <div className="mdr-speech-row">
          <Faucheuse talking />
          <p className="mdr-bubble">{pub.line}</p>
        </div>
        <div className="mdr-bilan">
          <Ranking entries={pub.ranking} limit={6} />
          {pub.gage && (
            <div className="mdr-gage">
              <p className="mdr-gage-title">Gage pour {pub.gage.name}</p>
              <p className="mdr-gage-text">{pub.gage.text}</p>
            </div>
          )}
        </div>
      </section>
    );
  }

  if (pub.phase === 'write') {
    return (
      <section className="game-host mdr" key={`w-${pub.number}`}>
        {head}
        <h2 className="mdr-prompt">{pub.prompt ?? 'Chacun sa phrase, sur son téléphone'}</h2>
        <p className="mdr-rule">
          {pub.kind === 'bluff' ? 'Inventez une fin fausse, mais crédible.' : 'Écrivez votre pire réponse.'}
        </p>
        <TimerBar remaining={remaining} total={pub.durationMs} />
        {waiting}
      </section>
    );
  }

  if (pub.phase === 'eclair' && pub.eclair) {
    return (
      <section className="game-host mdr" key={`e-${pub.number}-${pub.duel?.index ?? 0}`}>
        {head}
        <h2 className="mdr-prompt">Égalité ! Le plus rapide survit.</h2>
        <p className={`dt-feu ${pub.eclair.go ? 'is-go' : ''}`} role="status">
          {pub.eclair.go ? 'MOUREZ !' : 'ATTENDEZ…'}
        </p>
        <div className="dt-faces">
          {pub.eclair.joueurs.map((n) => (
            <span key={n} className={pub.eclair!.elimines.includes(n) ? 'is-out' : undefined}>
              <Avatar name={n} size="lg" />
              {n}
            </span>
          ))}
        </div>
      </section>
    );
  }

  const revealing = pub.phase === 'reveal';
  if (pub.kind === 'accusation') {
    return (
      <section className="game-host mdr" key={`a-${pub.number}-${pub.phase}`}>
        {head}
        <h2 className="mdr-prompt">{pub.prompt}</h2>
        {revealing ? (
          <ol className="mdr-verdict">
            {pub.verdict.length === 0 && <li>Personne n’a voté. Bande de lâches.</li>}
            {pub.verdict.map((v) => (
              <li key={v.id} className={v.voters.length === pub.verdict[0]?.voters.length ? 'is-guilty' : undefined}>
                <Avatar name={v.name} />
                <strong>{v.name}</strong>
                <span>{votesLabel(v.voters.length)}</span>
                <small>{v.voters.join(', ')}</small>
              </li>
            ))}
          </ol>
        ) : (
          <>
            <TimerBar remaining={remaining} total={pub.durationMs} />
            {waiting}
          </>
        )}
      </section>
    );
  }

  const best = Math.max(0, ...pub.options.map((o) => o.voters?.length ?? 0));
  return (
    <section className="game-host mdr" key={`v-${pub.number}-${pub.duel?.index ?? 0}-${pub.phase}`}>
      {head}
      <h2 className="mdr-prompt">{pub.prompt}</h2>
      <ul className={`mdr-options n${Math.min(pub.options.length, 5)}`}>
        {pub.options.map((o, i) => (
          <li
            key={o.id}
            style={{ animationDelay: `${i * 140}ms` }}
            className={
              revealing
                ? o.truth
                  ? 'is-truth'
                  : pub.kind !== 'bluff' && best > 0 && o.voters?.length === best
                    ? 'is-best'
                    : 'is-other'
                : undefined
            }
          >
            <p className="mdr-answer">{o.text}</p>
            {revealing && (
              <p className="mdr-by">
                {o.truth ? 'LA VRAIE RÉPONSE' : o.authors?.join(' et ')}
                {(o.voters?.length ?? 0) > 0 && (
                  <span>
                    {' '}
                    · {votesLabel(o.voters!.length)} ({o.voters!.join(', ')})
                  </span>
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
      {revealing && pub.eclair?.gagnant && <p className="mdr-rule">⚡ {pub.eclair.gagnant} l’emporte à l’éclair.</p>}
      {!revealing && (
        <>
          <p className="mdr-rule">
            {pub.kind === 'bluff' ? 'Une seule est vraie. Laquelle ?' : 'Laquelle vous achève ? Votez.'}
          </p>
          <TimerBar remaining={remaining} total={pub.durationMs} />
          {waiting}
        </>
      )}
    </section>
  );
}
