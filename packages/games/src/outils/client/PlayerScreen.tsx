import { useState } from 'react';
import { ChoixAmbiance } from '../../client/Ambiances.js';
import { useWakeLock, vibrate } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { Erreur, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { DES_MAX, DUREES, FACES, OUTILS, type Outil, type OutilsPrivate, type OutilsPublic } from '../module.js';
import { duree, NOM_OUTIL } from './commun.js';

type Envoi = ReturnType<typeof useEnvoi>;

export function OutilsPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as OutilsPublic | undefined;
  const me = playerState as OutilsPrivate | undefined;
  const envoi = useEnvoi(send);
  const [local, setLocal] = useState<Outil | null>(null);
  const reste = useRemaining(pub?.minuteur.fin || undefined, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ready') return <WaitingScreen title="La boîte à outils" text="Elle s’ouvre." />;
  // Chaque téléphone garde l’outil qu’il a choisi, même si un autre joueur change celui de la TV.
  const outil = local ?? pub.outil;
  return (
    <section className="player-game fade-in tl-phone ou-tel">
      <div className="ou-onglets" role="group" aria-label="Outils">
        {OUTILS.map((o) => (
          <button
            key={o}
            type="button"
            className={`btn small ${o === outil ? 'primary' : ''}`}
            aria-pressed={o === outil}
            onClick={() => {
              setLocal(o);
              void envoi.envoyer('outil', { outil: o });
            }}
          >
            <Objet e={NOM_OUTIL[o].e} />
            <span>{NOM_OUTIL[o].nom}</span>
          </button>
        ))}
      </div>
      {outil === 'des' && <Des envoi={envoi} />}
      {outil === 'minuteur' && <Minuteur envoi={envoi} pub={pub} reste={reste} />}
      {outil === 'scores' && <Scores envoi={envoi} pub={pub} />}
      {outil === 'buzzers' && <Buzzer envoi={envoi} place={me.buzz} />}
      {outil === 'tirage' && <TirageAuSort envoi={envoi} />}
      <Erreur texte={envoi.error} />
      <ChoixAmbiance
        actuelle={pub.ambiance}
        disabled={envoi.busy}
        onChange={(ambiance) => void envoi.envoyer('ambiance', { ambiance })}
      />
    </section>
  );
}

function Des({ envoi }: { envoi: Envoi }) {
  const [nombre, setNombre] = useState(2);
  const [faces, setFaces] = useState<number>(6);
  return (
    <>
      <p id="ou-nombre">Combien de dés ?</p>
      <div className="ou-rang" role="group" aria-labelledby="ou-nombre">
        {Array.from({ length: DES_MAX }, (_, i) => i + 1).map((n) => (
          <Puce key={n} actif={n === nombre} onClick={() => setNombre(n)} texte={String(n)} />
        ))}
      </div>
      <p id="ou-faces">Combien de faces ?</p>
      <div className="ou-rang" role="group" aria-labelledby="ou-faces">
        {FACES.map((f) => (
          <Puce key={f} actif={f === faces} onClick={() => setFaces(f)} texte={String(f)} />
        ))}
      </div>
      <button
        type="button"
        className="tl-gros"
        disabled={envoi.busy}
        onClick={() => {
          vibrate([20, 40, 20, 40, 60]);
          void envoi.envoyer('lancer', { nombre, faces });
        }}
      >
        🎲 Lancer
      </button>
    </>
  );
}

const Puce = ({ actif, texte, onClick }: { actif: boolean; texte: string; onClick: () => void }) => (
  <button type="button" className={`btn small ${actif ? 'primary' : ''}`} aria-pressed={actif} onClick={onClick}>
    {texte}
  </button>
);

function Minuteur({ envoi, pub, reste }: { envoi: Envoi; pub: OutilsPublic; reste: number }) {
  const marche = pub.minuteur.fin > 0;
  const geste = (g: string, secondes?: number) => void envoi.envoyer('minuteur', { geste: g, secondes });
  return (
    <>
      <p className="ou-temps">{duree(marche ? reste : pub.minuteur.reste)}</p>
      <div className="ou-rang" role="group" aria-label="Durée">
        {DUREES.map((d) => (
          <Puce
            key={d}
            actif={pub.minuteur.total === d * 1000}
            onClick={() => geste('regler', d)}
            texte={d < 60 ? `${d} s` : `${d / 60} min`}
          />
        ))}
      </div>
      <button
        type="button"
        className={`tl-gros ${marche ? 'is-non' : ''}`}
        disabled={envoi.busy}
        onClick={() => geste(marche ? 'pause' : 'lancer')}
      >
        {marche ? 'Pause' : 'Démarrer'}
      </button>
      <button type="button" className="btn" disabled={envoi.busy} onClick={() => geste('ajouter', 30)}>
        + 30 secondes
      </button>
    </>
  );
}

function Scores({ envoi, pub }: { envoi: Envoi; pub: OutilsPublic }) {
  const [pas, setPas] = useState(1);
  const [nom, setNom] = useState('');
  const [sur, setSur] = useState<'remettre' | 'terminer' | null>(null);
  // Ordre alphabétique : au doigt, une liste qui se réordonne ferait toucher la mauvaise ligne.
  const lignes = [...pub.scores].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return (
    <>
      <div className="ou-rang" role="group" aria-label="Points à chaque appui">
        {[1, 2, 5, 10, 50].map((n) => (
          <Puce key={n} actif={n === pas} onClick={() => setPas(n)} texte={`± ${n}`} />
        ))}
      </div>
      <ul className="ou-lignes">
        {lignes.map((x) => (
          <li key={x.playerId}>
            <button
              type="button"
              className="btn"
              aria-label={`Retirer ${pas} à ${x.name}`}
              disabled={envoi.busy}
              onClick={() => void envoi.envoyer('points', { id: x.playerId, delta: -pas })}
            >
              −
            </button>
            <span>
              {x.name} <strong>{x.points}</strong>
              {x.playerId.startsWith('invite-') && (
                <button
                  type="button"
                  className="ou-retirer"
                  aria-label={`Enlever ${x.name} du tableau`}
                  onClick={() => void envoi.envoyer('retirer', { id: x.playerId })}
                >
                  Enlever
                </button>
              )}
            </span>
            <button
              type="button"
              className="btn primary"
              aria-label={`Ajouter ${pas} à ${x.name}`}
              disabled={envoi.busy}
              onClick={() => void envoi.envoyer('points', { id: x.playerId, delta: pas })}
            >
              +
            </button>
          </li>
        ))}
      </ul>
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
        {(['remettre', 'terminer'] as const).map((a) => (
          <button
            key={a}
            type="button"
            className="btn small"
            disabled={envoi.busy}
            onClick={() => {
              // Un second appui confirme : un score de deux heures ne s’efface pas par erreur.
              if (sur !== a) return setSur(a);
              setSur(null);
              void envoi.envoyer(a);
            }}
          >
            {sur === a ? 'Vraiment ?' : a === 'remettre' ? 'Remettre à zéro' : 'Terminer'}
          </button>
        ))}
      </div>
    </>
  );
}

function Buzzer({ envoi, place }: { envoi: Envoi; place: number }) {
  const buzzer = () => {
    if (place >= 0) return;
    vibrate([90, 30, 40]);
    void envoi.envoyer('buzz');
  };
  return (
    <>
      <button
        type="button"
        className={`ou-buzzer ${place === 0 ? 'is-premier' : ''}`}
        disabled={place >= 0}
        onPointerDown={buzzer}
        onKeyDown={(e) => e.key === 'Enter' && buzzer()}
      >
        <span>{place < 0 ? 'BUZZ' : place === 0 ? 'Premier !' : `${place + 1}e`}</span>
      </button>
      <button type="button" className="btn" disabled={envoi.busy} onClick={() => void envoi.envoyer('rearmer')}>
        Réarmer les buzzers
      </button>
    </>
  );
}

function TirageAuSort({ envoi }: { envoi: Envoi }) {
  const [max, setMax] = useState(100);
  const choix = [
    ['joueur', '🎯', 'Un joueur'],
    ['ordre', '🔢', 'L’ordre du tour'],
    ['equipes2', '⚔️', '2 équipes'],
    ['equipes3', '🔱', '3 équipes'],
    ['piece', '🪙', 'Pile ou face'],
    ['nombre', '🎲', `Un nombre de 1 à ${max}`],
  ] as const;
  return (
    <>
      <div className="mj-choix">
        {choix.map(([quoi, e, texte]) => (
          <button
            key={quoi}
            type="button"
            className="btn"
            disabled={envoi.busy}
            onClick={() => void envoi.envoyer('tirer', { quoi, max })}
          >
            <span aria-hidden="true">
              <Objet e={e} />
            </span>
            <strong>{texte}</strong>
          </button>
        ))}
      </div>
      <div className="ou-rang" role="group" aria-label="Nombre maximum">
        {[10, 50, 100, 1000].map((n) => (
          <Puce key={n} actif={n === max} onClick={() => setMax(n)} texte={`1 à ${n}`} />
        ))}
      </div>
    </>
  );
}
