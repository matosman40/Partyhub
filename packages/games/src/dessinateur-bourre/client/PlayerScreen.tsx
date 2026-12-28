import { useRef, useState } from 'react';
import type { Trait } from '../../common/croquis.js';
import { CroquisPad, CroquisVue } from '../../client/croquis.js';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { OBJET_MAX, type BourrePrivate, type BourrePublic } from '../module.js';

export function BourrePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as BourrePublic | undefined;
  const me = playerState as BourrePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Fermez un œil, pour vous entraîner." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'objets') {
    if (me.propose) return <Patience icone="😈" titre="C’est cruel" texte="On attend les autres." />;
    return <Proposer me={me} send={send} />;
  }
  if (pub.phase === 'bilan') {
    return (
      <section className="player-game fade-in tl-phone">
        <h2>{pub.bilan?.trouve ? 'Reconnu !' : 'Perdu'}</h2>
        <CroquisVue traits={pub.traits} label="Le dessin" />
        <p>C’était {pub.bilan?.objet}.</p>
      </section>
    );
  }
  if (me.artiste)
    return <Artiste key={pub.tour} pub={pub} me={me} send={send} secondes={Math.ceil(remaining / 1000)} />;
  if (pub.phase === 'annonce')
    return (
      <Patience
        icone="🙈"
        titre={`${pub.artiste} va dessiner`}
        texte={me.devine ? 'Regardez la TV et devinez.' : `L’objet : ${me.objet}. Chut.`}
      />
    );
  return me.devine ? <Deviner send={send} /> : <Juger me={me} send={send} />;
}

function Proposer({ me, send }: { me: BourrePrivate; send: Send }) {
  const [liste, setListe] = useState(['', '']);
  const [n, setN] = useState(0);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Deux objets à faire dessiner</h2>
      <p className="muted">Les yeux fermés, je rappelle.</p>
      {liste.map((v, i) => (
        <label key={i} className="field">
          <span>Objet {i + 1}</span>
          <input
            value={v}
            maxLength={OBJET_MAX}
            placeholder="un canapé enceinte"
            onChange={(e) => setListe((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
          />
        </label>
      ))}
      <button
        type="button"
        className="btn small"
        onClick={() => {
          const vide = liste.findIndex((x) => x.trim() === '');
          const i = vide < 0 ? n % 2 : vide;
          setListe((l) => l.map((x, j) => (j === i ? (me.idees[n % Math.max(1, me.idees.length)] ?? '') : x)));
          setN((x) => x + 1);
        }}
      >
        Souffler
      </button>
      <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('objets', { liste })}>
        {liste.every((x) => x.trim() === '') ? 'Je laisse le jeu choisir' : 'Proposer'}
      </button>
      <Erreur texte={error} />
    </section>
  );
}

function Artiste({ pub, me, send, secondes }: { pub: BourrePublic; me: BourrePrivate; send: Send; secondes: number }) {
  const { busy, error, envoyer } = useEnvoi(send);
  const dernier = useRef(0);
  if (pub.phase === 'annonce') {
    return (
      <section className="player-game fade-in tl-phone">
        <h2>À dessiner</h2>
        <p className="tl-mot">{me.objet}</p>
        <p>Touchez le bouton, fermez les yeux, et dessinez n’importe où sur l’écran noir.</p>
        <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('pret')}>
          Je ferme les yeux
        </button>
        <Erreur texte={error} />
      </section>
    );
  }
  const tracer = (n: number, trait: Trait, fini: boolean) => {
    // Le trait part en direct sur la TV, sans noyer le réseau.
    const maintenant = performance.now();
    if (!fini && maintenant - dernier.current < 220) return;
    dernier.current = maintenant;
    void send('trait', { n, trait });
  };
  return (
    <section className="player-game tl-phone mj-atelier">
      <p className="mj-consigne">Yeux fermés ! {secondes} s</p>
      <CroquisPad aveugle onTrait={tracer} />
      {me.autres.length > 0 ? (
        <div className="mj-choix">
          {me.autres.map((a) => (
            <button
              key={a.id}
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void envoyer('trouve', { par: a.id })}
            >
              {a.name} a trouvé
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="btn big" disabled={busy} onClick={() => void envoyer('trouve')}>
          Ils ont trouvé !
        </button>
      )}
      <Erreur texte={error} />
    </section>
  );
}

function Deviner({ send }: { send: Send }) {
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>C’est quoi ?</h2>
      <p>Criez, ou tapez votre réponse. Autant d’essais que vous voulez.</p>
      <form
        className="mj-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (texte.trim()) void envoyer('deviner', { texte }).then((ok) => ok && setTexte(''));
        }}
      >
        <label>
          <span className="sr-only">Votre réponse</span>
          <input value={texte} maxLength={60} autoComplete="off" onChange={(e) => setTexte(e.target.value)} />
        </label>
        <button type="submit" className="tl-gros" disabled={busy || texte.trim() === ''}>
          Je propose
        </button>
      </form>
      <Erreur texte={error} />
    </section>
  );
}

function Juger({ me, send }: { me: BourrePrivate; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Vous arbitrez</h2>
      <p className="tl-mot">{me.objet}</p>
      <p>S’ils le disent à voix haute, soyez beau joueur.</p>
      <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('trouve')}>
        Ils ont trouvé
      </button>
      <Erreur texte={error} />
    </section>
  );
}
