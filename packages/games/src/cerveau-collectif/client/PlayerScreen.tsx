import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import type { CerveauPrivate, CerveauPublic } from '../module.js';

export function CerveauPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as CerveauPublic | undefined;
  const me = playerState as CerveauPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Allumez votre moitié de cerveau." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'jeu')
    return <Indices key={pub.numero} pub={pub} me={me} send={send} secondes={Math.ceil(remaining / 1000)} />;
  return (
    <Patience
      icone="🧠"
      titre={
        pub.bilan ? (pub.bilan.trouveur ? 'Bien joué, tous' : 'Raté, tous') : (pub.enigme?.titre ?? 'Regardez la TV')
      }
      texte={pub.bilan ? `C’était : ${pub.bilan.solution}` : 'Vos indices arrivent.'}
    />
  );
}

function Indices({
  pub,
  me,
  send,
  secondes,
}: {
  pub: CerveauPublic;
  me: CerveauPrivate;
  send: Send;
  secondes: number;
}) {
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  const enigme = pub.enigme!;
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-carte-tete">
        <strong>{enigme.titre}</strong> · {secondes} s
      </p>
      <h2>Vous seul savez que…</h2>
      <ul className="mj-indices">
        {me.indices.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      {enigme.choix.length > 0 ? (
        <>
          <p>Le coupable, quand vous êtes d’accord :</p>
          <div className="mj-choix">
            {enigme.choix.map((c) => (
              <button
                key={c}
                type="button"
                className="btn"
                disabled={busy || pub.essais.some((e) => e.texte === c)}
                onClick={() => void envoyer('reponse', { texte: c })}
              >
                {c}
              </button>
            ))}
          </div>
        </>
      ) : (
        <form
          className="mj-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (texte.trim()) void envoyer('reponse', { texte }).then((ok) => ok && setTexte(''));
          }}
        >
          <label>
            <span className="sr-only">La réponse du groupe</span>
            <input
              value={texte}
              maxLength={100}
              autoComplete="off"
              inputMode={enigme.genre === 'code' ? 'numeric' : 'text'}
              placeholder={enigme.genre === 'code' ? '4 chiffres' : 'La réponse du groupe'}
              onChange={(e) => setTexte(e.target.value)}
            />
          </label>
          <button type="submit" className="tl-gros" disabled={busy || texte.trim() === ''}>
            On tente ça · {pub.restants} essai{pub.restants > 1 ? 's' : ''}
          </button>
        </form>
      )}
      <Erreur texte={error} />
    </section>
  );
}
