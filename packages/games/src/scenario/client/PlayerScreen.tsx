import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen } from '../../client/ui.js';
import { TEXTE_MAX, type ScenarioPrive, type ScenarioPublic } from '../module.js';

export function ScenarioPlayer({ publicState, playerState, send }: PlayerViewProps) {
  const pub = publicState as ScenarioPublic | undefined;
  const me = playerState as ScenarioPrive | undefined;
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  const cle = `${pub.cle}-${pub.phase}`;
  switch (pub.phase) {
    case 'saisie':
      if (me.rendu) return <Patience icone={pub.icone} titre="C’est noté" texte="On attend les autres." />;
      return pub.choix.length > 0 ? (
        <Choix key={cle} pub={pub} interdit={me.interdit} send={send} />
      ) : (
        <Ecriture key={cle} pub={pub} send={send} />
      );
    case 'tirage':
      return <Patience icone="🎰" titre="La roue tourne…" texte="Regardez la TV." />;
    case 'gage':
      return <Gage key={cle} pub={pub} me={me} send={send} />;
    case 'choix':
      return <Designer key={cle} pub={pub} send={send} />;
    case 'bilan':
      if (pub.attendSuite) return <Suite key={cle} pub={pub} points={me.points} send={send} />;
      return (
        <Patience
          icone={pub.icone}
          titre={me.vise && pub.type === 'joueur' ? 'C’est vous !' : pub.mot || 'Regardez la TV'}
          texte={`${me.points} points pour vous.`}
        />
      );
    default:
      return <Patience icone={pub.icone} titre={pub.nom} texte="Ça commence." />;
  }
}

function Choix({ pub, interdit, send }: { pub: ScenarioPublic; interdit: number; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.enonce}</h2>
      <div className="db-votes fst-votes">
        {pub.choix.map((texte, i) => (
          <button
            key={i}
            type="button"
            className="btn"
            disabled={busy || i === interdit}
            onClick={() => void envoyer('reponse', { valeur: i })}
          >
            <span>{texte}</span>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}

function Ecriture({ pub, send }: { pub: ScenarioPublic; send: Send }) {
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  const nombre = pub.forme === 'nombre';
  const commun = {
    value: texte,
    maxLength: TEXTE_MAX,
    'aria-label': 'Votre réponse',
    placeholder: nombre ? 'Un nombre' : 'Votre réponse…',
  };
  return (
    <form
      className="player-game fade-in tl-phone pqt-tel"
      onSubmit={(e) => {
        e.preventDefault();
        void envoyer('reponse', { valeur: texte });
      }}
    >
      <h2>{pub.enonce}</h2>
      {nombre ? (
        <input {...commun} inputMode="decimal" autoComplete="off" onChange={(e) => setTexte(e.target.value)} />
      ) : (
        <textarea {...commun} rows={3} onChange={(e) => setTexte(e.target.value.replace(/\n/g, ' '))} />
      )}
      <button type="submit" className="tl-gros" disabled={busy || texte.trim() === ''}>
        Envoyer
      </button>
      <Erreur texte={error} />
    </form>
  );
}

function Gage({ pub, me, send }: { pub: ScenarioPublic; me: ScenarioPrive; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  const vote = pub.validation === 'vote';
  const juger = me.juge && pub.validation !== 'aucune' && !me.rendu;
  const trancher = (ok: boolean) =>
    void (vote ? envoyer('reponse', { valeur: ok ? 0 : 1 }) : envoyer('verdict', { ok }));
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.enonce}</h2>
      <p>{me.vise ? 'À vous de jouer !' : `C’est pour ${pub.cibles.join(', ')}.`}</p>
      {juger && (
        <div className="sc-verdict">
          <button type="button" className="tl-gros" disabled={busy} onClick={() => trancher(true)}>
            Réussi
          </button>
          <button type="button" className="tl-gros is-non" disabled={busy} onClick={() => trancher(false)}>
            Raté
          </button>
        </div>
      )}
      {vote && me.rendu && <p>Vote enregistré.</p>}
      <Erreur texte={error} />
    </section>
  );
}

function Designer({ pub, send }: { pub: ScenarioPublic; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Qui s’y colle ?</h2>
      <p>Mettez-vous d’accord : le premier qui touche un nom décide.</p>
      <div className="db-votes">
        {pub.candidats.map((c) => (
          <button
            key={c.id}
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void envoyer('designer', { id: c.id })}
          >
            <span>{c.nom}</span>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}

function Suite({ pub, points, send }: { pub: ScenarioPublic; points: number; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.mot || pub.enonce}</h2>
      <p>{points} points pour vous.</p>
      <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('suite')}>
        Suivant
      </button>
      <Erreur texte={error} />
    </section>
  );
}
