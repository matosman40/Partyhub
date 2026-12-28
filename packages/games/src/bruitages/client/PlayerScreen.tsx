import { useEffect, useRef, useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { canUseMedia, readMediaPrefs, requestMicrophone } from '../../client/media.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { recordVoice, type VoiceRecording } from '../../client/voice.js';
import { BRUIT_MS, type BruitagesPrivate, type BruitagesPublic } from '../module.js';

export function BruitagesPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as BruitagesPublic | undefined;
  const me = playerState as BruitagesPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Échauffez vos cordes vocales." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'studio') {
    if (me.pret) return <Patience icone="🎧" titre="C’est dans la boîte" texte="On attend les autres artistes." />;
    return <Studio me={me} send={send} secondes={Math.ceil(remaining / 1000)} />;
  }
  if (pub.phase === 'vote' && me.vote === null) return <Vote pub={pub} me={me} send={send} />;
  if (pub.phase === 'devine' && me.auteur)
    return <Patience icone="🤐" titre="C’est votre bruit" texte="Gardez un visage neutre." />;
  if (pub.phase === 'devine' && me.vote === null) return <Devine key={pub.mystere?.numero} pub={pub} send={send} />;
  if (pub.phase === 'vote' || pub.phase === 'devine')
    return <Patience icone="✅" titre="C’est noté" texte="Le verdict arrive." />;
  return <Patience icone="👂" titre="Écoutez la TV" texte={`${me.points} points pour vous.`} />;
}

function Studio({ me, send, secondes }: { me: BruitagesPrivate; send: Send; secondes: number }) {
  const [actif, setActif] = useState<number | null>(null);
  const [apercu, setApercu] = useState<Record<number, string>>({});
  const { busy, error, setError, envoyer } = useEnvoi(send);
  const prise = useRef<VoiceRecording | null>(null);
  useEffect(() => () => prise.current?.cancel(), []);

  async function enregistrer(n: number) {
    setError(null);
    if (!canUseMedia()) {
      setError('Micro indisponible : ouvrez PartyHub en HTTPS, certificat installé.');
      return;
    }
    try {
      const flux = await requestMicrophone(readMediaPrefs());
      setActif(n);
      prise.current = recordVoice(flux, BRUIT_MS);
      const son = await prise.current.done;
      setApercu((a) => ({ ...a, [n]: son }));
      await envoyer('bruit', { n, son });
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Accès au micro refusé. Autorisez-le dans les réglages du navigateur.'
          : 'L’enregistrement a échoué. Réessayez.',
      );
    }
    prise.current = null;
    setActif(null);
  }

  const reste = me.lot.length - me.faits.length;
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Faites le bruit !</h2>
      <p className="muted">Quatre secondes par image, à la bouche. Sans dire le mot. Il reste {secondes} s.</p>
      <ul className="mj-lot">
        {me.lot.map((b, n) => (
          <li key={b.id} className={me.faits.includes(n) ? 'is-fait' : undefined}>
            <span className="mj-lot-image" aria-hidden="true">
              {b.e}
            </span>
            <div>
              <strong>{b.nom}</strong>
              {n >= me.mysteresDes && <small>Mystère : les autres devront le deviner</small>}
              {apercu[n] && actif !== n && <audio controls src={apercu[n]} />}
            </div>
            <button
              type="button"
              className={`btn ${me.faits.includes(n) ? '' : 'primary'}`}
              disabled={actif !== null || busy}
              onClick={() => void enregistrer(n)}
            >
              {actif === n ? '🔴 Allez-y !' : me.faits.includes(n) ? 'Refaire' : 'Enregistrer'}
            </button>
          </li>
        ))}
      </ul>
      <Erreur texte={error} />
      <button
        type="button"
        className={`tl-gros ${reste > 0 ? 'is-non' : ''}`}
        disabled={actif !== null || busy}
        onClick={() => void envoyer('pret')}
      >
        {reste > 0 ? `Tant pis pour ${reste === 1 ? 'le dernier' : `les ${reste} autres`}` : 'J’ai tout enregistré'}
      </button>
    </section>
  );
}

function Vote({ pub, me, send }: { pub: BruitagesPublic; me: BruitagesPrivate; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Le meilleur bruit ?</h2>
      <div className="mj-choix">
        {pub.candidats.map((c, i) => (
          <button
            key={c.name}
            type="button"
            className="btn"
            disabled={busy || i === me.moi}
            onClick={() => void envoyer('vote', { choix: i })}
          >
            <span className="mj-lot-image" aria-hidden="true">
              {c.image.e}
            </span>
            <strong>{i === me.moi ? 'Vous' : c.name}</strong>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}

function Devine({ pub, send }: { pub: BruitagesPublic; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>C’était quoi, ce bruit ?</h2>
      <div className="mj-choix">
        {pub.mystere!.choix.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void envoyer('vote', { choix: i })}
          >
            <span className="mj-lot-image" aria-hidden="true">
              {c.e}
            </span>
            <strong>{c.nom}</strong>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
