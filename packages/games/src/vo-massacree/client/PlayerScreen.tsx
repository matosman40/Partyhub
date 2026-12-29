import { useEffect, useRef, useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { canUseMedia, readMediaPrefs, requestMicrophone } from '../../client/media.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { liste } from '../../doublage/client/HostScreen.js';
import { Niveau, Prompteur } from '../../doublage/client/PlayerScreen.js';
import { insecable } from '../../doublage/client/types.js';
import { LIGNE_MAX } from '../module.js';
import type { VoMassacreePrivate, VoMassacreePublic } from './types.js';

type Send = PlayerViewProps['send'];
type Micro = { current: MediaStream | null };

export function VoMassacreePlayer({ publicState, playerState, now, send }: PlayerViewProps) {
  const pub = publicState as VoMassacreePublic | undefined;
  const me = playerState as VoMassacreePrivate | undefined;
  const micro = useRef<MediaStream | null>(null);
  const phase = pub?.phase;
  useWakeLock(Boolean(phase) && phase !== 'final');

  const liberer = () => {
    micro.current?.getTracks().forEach((t) => t.stop());
    micro.current = null;
  };
  useEffect(() => {
    if (phase !== 'coulisses' && phase !== 'doublage') liberer();
  }, [phase]);
  useEffect(() => liberer, []);

  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt la séance" text="Taillez votre plume." />;
  if (pub.phase === 'final' || !pub.scene) return <FinalScreen points={me.points} rank={me.rank} />;
  if (me.equipe < 0) return <WaitingScreen title="Vous arrivez en plein film" text="À vous au prochain extrait." />;
  if (pub.phase === 'ecriture' && !me.rendu) return <Pupitre key={pub.manche} me={me} send={send} />;
  if (pub.phase === 'coulisses' && me.partition) {
    return (
      <Coulisses
        me={me}
        send={send}
        micro={micro}
        garder={(flux) => {
          liberer();
          micro.current = flux;
        }}
      />
    );
  }
  if (pub.phase === 'doublage' && me.role) {
    return (
      <Prompteur
        key={pub.version}
        scene={pub.scene}
        role={me.role}
        endsAt={pub.endsAt}
        now={now}
        micro={micro}
        send={send}
      />
    );
  }
  if (pub.phase === 'vote' && me.aNoter) return <Bulletin pub={pub} droit={me.aNoter} send={send} />;

  const mots: Partial<Record<VoMassacreePublic['phase'], [string, string]>> = {
    ecriture: ['C’est envoyé', 'Quelqu’un va devoir dire ça à voix haute.'],
    doublage: ['Chut !', `${liste(pub.comediens)} au micro. Votre rire s’entendra dans le film.`],
    rediffusion: ['Regardez la TV', 'C’est du grand cinéma.'],
    vote: ['Bulletin déposé', 'Le verdict arrive.'],
    bilan: ['Le verdict', `${me.points} points pour vous.`],
  };
  const [titre, texte] = mots[pub.phase] ?? ['Regardez la TV', 'Après, c’est vous qui écrivez.'];
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-icone" aria-hidden="true">
        🍿
      </p>
      <h2>{titre}</h2>
      <p>{texte}</p>
    </section>
  );
}

function Pupitre({ me, send }: { me: VoMassacreePrivate; send: Send }) {
  const [lignes, setLignes] = useState<string[]>(() => me.aEcrire.map(() => ''));
  const [appuis, setAppuis] = useState<number[]>(() => me.aEcrire.map(() => 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ecrire = (i: number, texte: string) => setLignes((l) => l.map((x, j) => (j === i ? texte : x)));
  return (
    <section className="player-game fade-in tl-phone">
      <h2>À vos plumes</h2>
      <p className="muted">Une ligne vide sera soufflée par la TV.</p>
      <ol className="db-texte fst-lignes">
        {me.aEcrire.map((r, i) => (
          <li key={r.numero} className="is-moi">
            <label>
              <span>
                {r.numero}. {r.qui} · {r.secondes} s
              </span>
              <textarea
                rows={2}
                maxLength={LIGNE_MAX}
                value={lignes[i]}
                placeholder="Il ou elle dit…"
                onChange={(e) => ecrire(i, e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                ecrire(i, r.idees[appuis[i]! % Math.max(1, r.idees.length)] ?? '');
                setAppuis((l) => l.map((x, j) => (j === i ? x + 1 : x)));
              }}
            >
              Souffler
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="tl-gros db-pret"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          void send('lignes', { lignes }).then((r) => {
            setBusy(false);
            if (!r.ok) setError(r.error ?? 'Refusé');
          });
        }}
      >
        Envoyer
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Le texte des autres, à découvrir avant de le dire. Le micro s’ouvre ici, au geste du joueur. */
function Coulisses({
  me,
  send,
  micro,
  garder,
}: {
  me: VoMassacreePrivate;
  send: Send;
  micro: Micro;
  garder: (flux: MediaStream) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { role, rang, auteurs, lignes } = me.partition!;

  async function partir(avecMicro: boolean) {
    setError(null);
    setBusy(true);
    try {
      if (avecMicro) {
        if (!canUseMedia()) throw new Error('indisponible');
        garder(await requestMicrophone(readMediaPrefs()));
      }
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Micro refusé. Autorisez-le dans les réglages du navigateur, ou jouez sans enregistrer.'
          : 'Micro indisponible : ouvrez PartyHub en HTTPS, certificat installé.',
      );
      return;
    }
    const res = await send('pret', { micro: avecMicro });
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Refusé');
  }

  return (
    <section className={`player-game fade-in tl-phone db-tel is-${role}`}>
      <h2>{me.pret ? 'En place !' : 'Votre texte'}</h2>
      <p className="muted">
        Écrit par {liste(auteurs)}. Vous passez {rang === 1 ? 'en premier' : `en numéro ${rang}`}.
      </p>
      {me.pret && <Niveau micro={micro} />}
      <ol className="db-texte">
        {lignes.map((l, i) => (
          <li key={i} className={l.moi ? 'is-moi vom-moi' : undefined}>
            {l.moi && (
              <span>
                {l.qui} · {l.secondes} s
              </span>
            )}
            {insecable(l.texte)}
          </li>
        ))}
      </ol>
      {!me.pret && (
        <>
          <button type="button" className="tl-gros db-pret" disabled={busy} onClick={() => void partir(true)}>
            Je suis prêt
          </button>
          <button type="button" className="btn small" disabled={busy} onClick={() => void partir(false)}>
            Jouer sans micro
          </button>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

const ETOILES = [1, 2, 3, 4, 5];

function Rangee({ nom, note, noter }: { nom: string; note: number | null; noter: (n: number) => void }) {
  return (
    <div className="vom-note">
      <p>{nom}</p>
      <div className="karaoke-stars" role="group" aria-label={nom}>
        {ETOILES.map((n) => (
          <button
            key={n}
            type="button"
            className={`karaoke-star ${note !== null && n <= note ? 'selected' : ''}`}
            aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
            aria-pressed={note === n}
            onClick={() => noter(n)}
          >
            ★
          </button>
        ))}
      </div>
    </div>
  );
}

function Bulletin({
  pub,
  droit,
  send,
}: {
  pub: VoMassacreePublic;
  droit: NonNullable<VoMassacreePrivate['aNoter']>;
  send: Send;
}) {
  const [textes, setTextes] = useState<Array<number | null>>(() => droit.textes.map(() => null));
  const [voix, setVoix] = useState<Array<number | null>>(() => droit.voix.map(() => null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const complet = [droit.textes, droit.voix].every((d, k) => d.every((oui, i) => !oui || (k ? voix : textes)[i]));
  const mettre = (liste_: Array<number | null>, i: number, n: number) => liste_.map((x, j) => (j === i ? n : x));
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Votre bulletin</h2>
      {pub.versions.map((v, i) => (
        <div key={i} className="vom-version">
          <p className="vom-replique">« {v.extrait.slice(0, 2).join(' / ')} »</p>
          {droit.textes[i] && (
            <Rangee
              nom={`✍️ Texte de ${liste(v.textes)}`}
              note={textes[i] ?? null}
              noter={(n) => setTextes((t) => mettre(t, i, n))}
            />
          )}
          {droit.voix[i] && (
            <Rangee
              nom={`🎙️ Voix de ${liste(v.voix)}`}
              note={voix[i] ?? null}
              noter={(n) => setVoix((t) => mettre(t, i, n))}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className="tl-gros db-pret"
        disabled={busy || !complet}
        onClick={() => {
          setBusy(true);
          setError(null);
          void send('note', { textes, voix }).then((r) => {
            setBusy(false);
            if (!r.ok) setError(r.error ?? 'Refusé');
          });
        }}
      >
        Voter
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
