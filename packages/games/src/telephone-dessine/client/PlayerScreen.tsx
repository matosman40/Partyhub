import { useState } from 'react';
import type { Trait } from '../../common/croquis.js';
import { CroquisPad, CroquisVue } from '../../client/croquis.js';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { PHRASE_MAX, type TelephonePrivate, type TelephonePublic } from '../module.js';

export function TelephonePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as TelephonePublic | undefined;
  const me = playerState as TelephonePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Échauffez vos doigts." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  const cle = `${pub.manche}-${pub.etape}`;
  const secondes = Math.ceil(remaining / 1000);
  if (pub.phase === 'ecrire' || pub.phase === 'dessiner' || pub.phase === 'deviner') {
    if (me.rendu) return <Patience icone="📮" titre="C’est parti chez le voisin" texte="On attend les plus lents." />;
    if (pub.phase === 'dessiner') return <Dessiner key={cle} me={me} send={send} secondes={secondes} />;
    return <Ecrire key={cle} me={me} send={send} secondes={secondes} />;
  }
  if (pub.phase === 'vote' && me.vote === null) return <Vote pub={pub} me={me} send={send} />;
  if (pub.phase === 'vote') return <Patience icone="🗳️" titre="Vote enregistré" texte="Le verdict arrive." />;
  return <Patience icone="📖" titre="Regardez la TV" texte="Le carnet se déroule, page après page." />;
}

function Ecrire({ me, send, secondes }: { me: TelephonePrivate; send: Send; secondes: number }) {
  const [texte, setTexte] = useState('');
  const [idee, setIdee] = useState(0);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{me.recu ? 'C’est quoi, ça ?' : 'Votre phrase à dessiner'}</h2>
      {me.recu?.dessin && <CroquisVue traits={me.recu.dessin} label="Le dessin à deviner" />}
      <form
        className="mj-form"
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer('texte', { texte });
        }}
      >
        <label>
          <span className="sr-only">{me.recu ? 'Votre réponse' : 'Votre phrase'}</span>
          <textarea
            rows={3}
            maxLength={PHRASE_MAX}
            value={texte}
            placeholder={me.recu ? 'On dirait…' : 'Un nain qui…'}
            onChange={(e) => setTexte(e.target.value)}
          />
        </label>
        {me.idees.length > 0 && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setTexte(me.idees[idee % me.idees.length]!);
              setIdee((n) => n + 1);
            }}
          >
            Souffler
          </button>
        )}
        <button type="submit" className="tl-gros" disabled={busy || texte.trim() === ''}>
          Envoyer · {secondes} s
        </button>
      </form>
      <Erreur texte={error} />
    </section>
  );
}

function Dessiner({ me, send, secondes }: { me: TelephonePrivate; send: Send; secondes: number }) {
  const [traits, setTraits] = useState<Trait[]>([]);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone mj-atelier">
      <p className="mj-consigne">« {me.recu?.texte} »</p>
      <CroquisPad
        onChange={(t) => {
          setTraits(t);
          // Le brouillon part à chaque trait : si le temps s’arrête, rien n’est perdu.
          void send('dessin', { traits: t, fini: false });
        }}
      />
      <button
        type="button"
        className="tl-gros"
        disabled={busy || traits.length === 0}
        onClick={() => void envoyer('dessin', { traits, fini: true })}
      >
        J’ai fini · {secondes} s
      </button>
      <Erreur texte={error} />
    </section>
  );
}

function Vote({ pub, me, send }: { pub: TelephonePublic; me: TelephonePrivate; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>La page la plus drôle ?</h2>
      <div className="mj-choix">
        {pub.carnet!.pages.map((p, i) => (
          <button
            key={i}
            type="button"
            className="btn"
            disabled={busy || me.mesPages.includes(i)}
            onClick={() => void envoyer('vote', { page: i })}
          >
            {p.dessin ? <CroquisVue traits={p.dessin} label="Dessin" /> : <span>« {p.texte} »</span>}
            <strong>{me.mesPages.includes(i) ? 'La vôtre' : `${i + 1}. ${p.auteur}`}</strong>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
