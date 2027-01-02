import { useState } from 'react';
import { ChoixAmbiance } from '../../client/Ambiances.js';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { Erreur, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { duree } from '../../outils/client/commun.js';
import { FICHES, JEUX_TABLE } from '../jeux.js';
import type { TablePrivate, TablePublic } from '../module.js';

type Envoi = ReturnType<typeof useEnvoi>;

export function TablePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as TablePublic | undefined;
  const me = playerState as TablePrivate | undefined;
  const envoi = useEnvoi(send);
  const reste = useRemaining(pub?.endsAt || undefined, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ready') return <WaitingScreen title="Papier, crayon et cie" text="Sortez les stylos." />;
  const fiche = pub.jeu ? FICHES[pub.jeu] : null;
  const agir = (type: string, payload: unknown = {}) => void envoi.envoyer(type, payload);

  return (
    <section className="player-game fade-in tl-phone ou-tel tb-tel">
      {pub.phase === 'menu' && (
        <>
          <h2>On joue à quoi ?</h2>
          <div className="tb-choix">
            {JEUX_TABLE.map((j) => (
              <button
                key={j}
                type="button"
                className="btn"
                disabled={envoi.busy}
                onClick={() => agir('choisir', { jeu: j })}
              >
                <Objet e={FICHES[j].icone} />
                <span>
                  <strong>{FICHES[j].nom}</strong>
                  <small>{FICHES[j].materiel}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {pub.phase === 'manche' && fiche && (
        <>
          <h2>{me.secret ?? (pub.acteur ? `${pub.acteur} a le sujet` : fiche.nom)}</h2>
          <p>{me.secret ? 'Chut ! Vous seul voyez ce sujet.' : fiche.regle}</p>
          {pub.enCours && (
            <p className="ou-temps" role="timer">
              {duree(reste)}
            </p>
          )}
          {!pub.enCours && (!pub.acteur || me.secret !== null) && (
            <button type="button" className="tl-gros" disabled={envoi.busy} onClick={() => agir('lancer')}>
              Lancer le chrono
            </button>
          )}
          {pub.enCours && (
            <button type="button" className="tl-gros is-non" disabled={envoi.busy} onClick={() => agir('stop')}>
              Stop !
            </button>
          )}
          {!pub.enCours && (
            <div className="ou-rang">
              {(!pub.acteur || me.secret !== null) && (
                <button type="button" className="btn small" disabled={envoi.busy} onClick={() => agir('autre')}>
                  Un autre sujet
                </button>
              )}
              <button type="button" className="btn small" disabled={envoi.busy} onClick={() => agir('menu')}>
                Changer de jeu
              </button>
            </div>
          )}
        </>
      )}

      {pub.phase === 'points' && fiche && <Compter pub={pub} envoi={envoi} aide={fiche.points} />}

      {pub.phase === 'tableau' && (
        <>
          <h2>{me.points} points pour vous</h2>
          <button type="button" className="tl-gros" disabled={envoi.busy} onClick={() => agir('suite')}>
            Manche suivante
          </button>
          <button type="button" className="btn" disabled={envoi.busy} onClick={() => agir('menu')}>
            Changer de jeu
          </button>
        </>
      )}

      <Erreur texte={envoi.error} />
      <ChoixAmbiance
        actuelle={pub.ambiance}
        disabled={envoi.busy}
        onChange={(ambiance) => agir('ambiance', { ambiance })}
      />
      {pub.phase !== 'manche' && <Tableau pub={pub} envoi={envoi} />}
    </section>
  );
}

const PAS = [1, 5, 10, 50];

function Compter({ pub, envoi, aide }: { pub: TablePublic; envoi: Envoi; aide: string }) {
  const [pas, setPas] = useState(1);
  const change = (id: string, delta: number) => void envoi.envoyer('gain', { id, delta });
  return (
    <>
      <h2>Les points de la manche</h2>
      <p>{aide}</p>
      <div className="ou-rang" role="group" aria-label="Points à chaque appui">
        {PAS.map((n) => (
          <button
            key={n}
            type="button"
            className={`btn small ${n === pas ? 'primary' : ''}`}
            aria-pressed={n === pas}
            onClick={() => setPas(n)}
          >
            ± {n}
          </button>
        ))}
      </div>
      <ul className="ou-lignes">
        {pub.lignes.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              className="btn"
              aria-label={`Retirer ${pas} à ${l.nom}`}
              disabled={envoi.busy}
              onClick={() => change(l.id, -pas)}
            >
              −
            </button>
            <span>
              {l.nom} <strong>{l.gain}</strong>
            </span>
            <button
              type="button"
              className="btn primary"
              aria-label={`Ajouter ${pas} à ${l.nom}`}
              disabled={envoi.busy}
              onClick={() => change(l.id, pas)}
            >
              +
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="tl-gros" disabled={envoi.busy} onClick={() => void envoi.envoyer('valider')}>
        Valider la manche
      </button>
      {pub.jeu === 'libre' && (
        <button type="button" className="btn small" disabled={envoi.busy} onClick={() => void envoi.envoyer('menu')}>
          Changer de jeu
        </button>
      )}
    </>
  );
}

/** Ce qu’on règle rarement : invités, sens du classement, fin de partie. */
function Tableau({ pub, envoi }: { pub: TablePublic; envoi: Envoi }) {
  const [nom, setNom] = useState('');
  const [sur, setSur] = useState(false);
  const invites = pub.lignes.filter((l) => l.invite);
  return (
    <details className="tb-ambiance">
      <summary>Joueurs et fin de partie</summary>
      <form
        className="ou-ajout"
        onSubmit={(e) => {
          e.preventDefault();
          void envoi.envoyer('ajouter', { nom }).then((bon) => bon && setNom(''));
        }}
      >
        <input
          value={nom}
          maxLength={16}
          placeholder="Joueur sans téléphone"
          aria-label="Nom d’un joueur sans téléphone"
          onChange={(e) => setNom(e.target.value)}
        />
        <button type="submit" className="btn" disabled={envoi.busy || !nom.trim()}>
          Ajouter
        </button>
      </form>
      <div className="ou-rang">
        {invites.map((l) => (
          <button
            key={l.id}
            type="button"
            className="btn small"
            disabled={envoi.busy}
            onClick={() => void envoi.envoyer('retirer', { id: l.id })}
          >
            Enlever {l.nom}
          </button>
        ))}
        <button
          type="button"
          className={`btn small ${pub.petit ? 'primary' : ''}`}
          aria-pressed={pub.petit}
          disabled={envoi.busy}
          onClick={() => void envoi.envoyer('sens', { petit: !pub.petit })}
        >
          Le plus petit total gagne
        </button>
        <button
          type="button"
          className="btn small"
          disabled={envoi.busy}
          onClick={() => {
            // Un second appui confirme : une soirée de scores ne se ferme pas par erreur.
            if (!sur) return setSur(true);
            void envoi.envoyer('terminer');
          }}
        >
          {sur ? 'Vraiment terminer ?' : 'Terminer'}
        </button>
      </div>
    </details>
  );
}
