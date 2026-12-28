import { Objet } from '../../client/Objet.js';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import { canUseMedia, readMediaPrefs, requestCamera, requestMicrophone } from '../../client/media.js';
import { Avatar, Countdown, WaitingScreen } from '../../client/ui.js';
import { recordVoice, type VoiceRecording } from '../../client/voice.js';
import { SON_MS } from '../limits.js';
import { reduire, reduireImage } from './images.js';
import type { TourneePrivate, TourneePublic } from './types.js';

type Send = PlayerViewProps['send'];

/** Envoi d’une action : un seul à la fois, et le refus du serveur s’affiche. */
function useAction(send: Send) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function act(type: string, payload: unknown = {}) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await send(type, payload);
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Refusé');
  }
  return { busy, error, setError, act };
}

function Erreur({ text }: { text: string | null }) {
  return text ? (
    <p className="error" role="alert">
      {text}
    </p>
  ) : null;
}

export function TourneePlayer({ publicState, playerState, playerId, now, send }: PlayerViewProps) {
  const pub = publicState as TourneePublic | undefined;
  const me = playerState as TourneePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Installez-vous" text="La tournée commence sur la TV." />;
  if (pub.phase === 'final') return <Fin pub={pub} me={me} />;
  return (
    <section className="player-game fade-in mdr-phone dt-phone">
      {pub.phase !== 'annonce' && (
        <div className="round-info">
          <span aria-hidden="true">
            <Objet e={pub.phase === 'couples' ? '💞' : pub.icon} />
          </span>{' '}
          {pub.phase === 'couples' ? 'Avant de commencer' : pub.title}
          {pub.pending.length > 0 && (
            <>
              {' '}
              · <Countdown remaining={remaining} />
            </>
          )}
        </div>
      )}
      <Etape key={`${pub.manche}-${pub.phase}`} pub={pub} me={me} playerId={playerId} send={send} />
      {pub.regle && <Balancer pub={pub} me={me} playerId={playerId} send={send} />}
    </section>
  );
}

function Etape({ pub, me, playerId, send }: { pub: TourneePublic; me: TourneePrivate; playerId: string; send: Send }) {
  const { busy, error, act } = useAction(send);
  const choisir = (choix: string) => void act('choix', { choix });
  const autres = pub.joueurs.filter((j) => j.id !== playerId);
  const faces = (list: Array<{ id: string; name: string }>, mine: string | null, disabled = false) => (
    <div className="mdr-choices">
      {list.map((j) => (
        <button
          key={j.id}
          type="button"
          className={mine === j.id ? 'is-mine' : undefined}
          disabled={busy || disabled || mine !== null}
          onClick={() => choisir(j.id)}
        >
          <Avatar name={j.name} />
          <span>{j.id === playerId ? `${j.name} (vous)` : j.name}</span>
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

  if (pub.phase === 'couples') {
    return (
      <>
        <h2 className="question-small">Vous êtes en couple avec…</h2>
        {faces(autres, me.reponse)}
        <button type="button" className="btn big" disabled={busy || me.reponse !== null} onClick={() => choisir('')}>
          Personne ici
        </button>
        {me.reponse !== null && fait}
        <Erreur text={error} />
      </>
    );
  }

  if (pub.phase === 'jeu') {
    if (pub.kind === 'reflexe') {
      return (
        <>
          <button
            type="button"
            className="dt-buzz"
            disabled={me.reponse !== null}
            onPointerDown={() => void act('trinquer')}
          >
            {me.reponse === null ? 'Trinquer' : me.reponse === 'tot' ? 'Trop tôt !' : 'Touché !'}
          </button>
          <p>Appuyez quand la TV affiche « TRINQUEZ ! ».</p>
        </>
      );
    }
    if (pub.kind === 'regle') {
      return (
        <>
          <h2>{pub.prompt}</h2>
          <p>Pendant trois manches. Quelqu’un l’oublie ? Balancez-le d’ici.</p>
        </>
      );
    }
    if (me.reponse !== null) {
      return (
        <>
          <p className="big">{me.reponse === 'absent' ? 'Vous passez.' : 'C’est parti ✔'}</p>
          <p className="muted">
            {pub.pending.length > 0 ? `On attend : ${pub.pending.join(', ')}` : 'Regardez la TV.'}
          </p>
        </>
      );
    }
    if (pub.kind === 'photo') return <Photo titre={pub.prompt} send={send} />;
    if (pub.kind === 'concours') return <Concours titre={pub.prompt} send={send} />;
    if (pub.kind === 'son') return <Cri titre={pub.prompt} send={send} />;
    if (pub.kind === 'eau') {
      return (
        <>
          <h2>{pub.prompt}</h2>
          <button type="button" className="btn primary big" disabled={busy} onClick={() => choisir('bu')}>
            Verre d’eau bu 💧
          </button>
          <Erreur text={error} />
        </>
      );
    }
    if (pub.kind === 'legende') {
      return (
        <>
          {pub.photo && <img className="dt-apercu is-small" src={pub.photo} alt="Photo à légender" />}
          <div className="mdr-choices dt-textes">
            {me.main.map((texte, i) => (
              <button key={texte} type="button" disabled={busy} onClick={() => choisir(String(i))}>
                <span>{texte}</span>
              </button>
            ))}
          </div>
          <Erreur text={error} />
        </>
      );
    }
    if (pub.kind === 'jamais') {
      return (
        <>
          <h2 className="question-small">{pub.prompt}</h2>
          <div className="dt-deux">
            <button type="button" className="btn big" disabled={busy} onClick={() => choisir('fait')}>
              Déjà fait 😈
            </button>
            <button type="button" className="btn primary big" disabled={busy} onClick={() => choisir('jamais')}>
              Jamais 😇
            </button>
          </div>
          <Erreur text={error} />
        </>
      );
    }
    if (pub.kind === 'couple') {
      return (
        <>
          <h2 className="question-small">{pub.prompt}</h2>
          {me.couple ? (
            <>
              {faces(me.couple, null)}
              <p className="muted">Répondez sans vous regarder.</p>
            </>
          ) : (
            <>
              <p>{pub.couples[0]?.join(' et ')} vont-ils répondre pareil ?</p>
              <div className="dt-deux">
                <button type="button" className="btn primary big" disabled={busy} onClick={() => choisir('accord')}>
                  Oui ❤️
                </button>
                <button type="button" className="btn big" disabled={busy} onClick={() => choisir('desaccord')}>
                  Non 💔
                </button>
              </div>
            </>
          )}
          <Erreur text={error} />
        </>
      );
    }
    return (
      <>
        <h2 className="question-small">{pub.prompt}</h2>
        {faces(pub.joueurs, null)}
        <Erreur text={error} />
      </>
    );
  }

  if (pub.phase === 'ecoute') return <p className="big">Écoutez la TV…</p>;

  if (pub.phase === 'vote') {
    return (
      <>
        <h2 className="question-small">{pub.kind === 'legende' ? 'La pire légende ?' : pub.prompt}</h2>
        <div className={`mdr-choices ${pub.kind === 'legende' ? 'dt-textes' : 'dt-vignettes'}`}>
          {pub.envois.map((e) => (
            <button
              key={e.id}
              type="button"
              className={me.vote === e.id ? 'is-mine' : undefined}
              disabled={busy || me.vote !== null || e.id === me.monEnvoi}
              onClick={() => choisir(e.id)}
            >
              <span className="dt-numero">{e.id}</span>
              {e.url && pub.kind !== 'son' && <img src={e.url} alt="" />}
              {e.texte && <span>{e.texte}</span>}
              {e.id === me.monEnvoi && <small>la vôtre</small>}
            </button>
          ))}
        </div>
        {me.vote !== null && fait}
        <Erreur text={error} />
      </>
    );
  }

  if (pub.phase === 'designe') {
    return me.jeDesigne ? (
      <>
        <h2>Vous gagnez ! Qui paie ?</h2>
        {faces(autres, null)}
        <Erreur text={error} />
      </>
    ) : (
      <p className="big">{pub.gagnant} choisit sa victime…</p>
    );
  }

  if (pub.phase === 'peine' && me.peine) {
    if (me.peine.choix !== 'attente') return fait;
    const peine = (choix: string) => void act('peine', { choix });
    return (
      <>
        <h2>C’est pour vous.</h2>
        <button type="button" className="btn primary big" disabled={busy} onClick={() => peine('gage')}>
          Un gage 🎭 (+150)
        </button>
        <p className="dt-gage">{me.peine.gage}</p>
        {pub.boisson && !me.soif ? (
          <button type="button" className="btn big" disabled={busy} onClick={() => peine('gorgee')}>
            Une gorgée 🍻
          </button>
        ) : (
          pub.boisson && (
            <button type="button" className="btn big" disabled={busy} onClick={() => peine('eau')}>
              Un verre d’eau 💧
            </button>
          )
        )}
        <button type="button" className="link-btn" disabled={busy} onClick={() => peine('passe')}>
          Je passe
        </button>
        <Erreur text={error} />
      </>
    );
  }

  if (pub.phase === 'sanction' && me.peine?.choix === 'gage') {
    return (
      <div className="mdr-gage">
        <p className="mdr-gage-title">À vous de jouer !</p>
        <p className="mdr-gage-text">{me.peine.gage}</p>
      </div>
    );
  }

  return (
    <>
      <p className={`verdict ${me.gain > 0 ? 'ok' : 'ko'}`}>{me.gain > 0 ? `+${me.gain}` : 'Rien pour vous'}</p>
      <p>Total : {me.points} points</p>
    </>
  );
}

/** Dénoncer celui qui oublie la règle : deux gestes, possible à tout moment. */
function Balancer({
  pub,
  me,
  playerId,
  send,
}: {
  pub: TourneePublic;
  me: TourneePrivate;
  playerId: string;
  send: Send;
}) {
  const [open, setOpen] = useState(false);
  const { busy, error, act } = useAction(send);
  if (me.balanceFaite) return null;
  return (
    <aside className="dt-balancer">
      <p className="small">📜 {pub.regle?.text}</p>
      {open ? (
        <div className="dt-balancer-choix">
          {pub.joueurs
            .filter((j) => j.id !== playerId)
            .map((j) => (
              <button
                key={j.id}
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() => void act('balancer', { choix: j.id }).then(() => setOpen(false))}
              >
                {j.name}
              </button>
            ))}
        </div>
      ) : (
        <button type="button" className="btn small" onClick={() => setOpen(true)}>
          Balancer quelqu’un
        </button>
      )}
      <Erreur text={error} />
    </aside>
  );
}

/** Aperçu d’une image, puis envoi. */
function Apercu({ image, refaire, send }: { image: string; refaire: () => void; send: Send }) {
  const { busy, error, act } = useAction(send);
  return (
    <>
      <img className="dt-apercu" src={image} alt="Votre image" />
      <div className="dt-deux">
        <button type="button" className="btn big" disabled={busy} onClick={refaire}>
          Refaire
        </button>
        <button type="button" className="btn primary big" disabled={busy} onClick={() => void act('photo', { image })}>
          {busy ? 'Envoi…' : 'Envoyer'}
        </button>
      </div>
      <Erreur text={error} />
    </>
  );
}

function Passer({ send }: { send: Send }) {
  const { busy, act } = useAction(send);
  return (
    <button type="button" className="link-btn" disabled={busy} onClick={() => void act('absent')}>
      Je passe cette manche
    </button>
  );
}

/** Fichier choisi sur le téléphone : `camera` ouvre directement l’appareil photo, et marche même sans certificat. */
function Fichier({
  label,
  camera,
  onImage,
  onError,
}: {
  label: string;
  camera?: boolean;
  onImage: (url: string) => void;
  onError: (text: string) => void;
}) {
  function choisi(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) reduireImage(file).then(onImage, (err: Error) => onError(err.message));
  }
  return (
    <label className={`btn big dt-fichier ${camera ? 'primary' : ''}`}>
      {label}
      <input type="file" accept="image/*" {...(camera ? { capture: 'user' as const } : {})} onChange={choisi} />
    </label>
  );
}

function Photo({ titre, send }: { titre: string; send: Send }) {
  const video = useRef<HTMLVideoElement>(null);
  const [face, setFace] = useState<'user' | 'environment'>('user');
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [secours, setSecours] = useState(!canUseMedia());

  useEffect(() => {
    if (secours || image) return undefined;
    let stream: MediaStream | null = null;
    let gone = false;
    setLive(false);
    requestCamera(readMediaPrefs(), face).then(
      (s) => {
        stream = s;
        if (gone || !video.current) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        return video.current.play().catch(() => undefined);
      },
      () => {
        if (!gone) setSecours(true);
      },
    );
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [face, image, secours]);

  function prendre() {
    const v = video.current;
    if (!v) return;
    try {
      setImage(reduire(v, v.videoWidth, v.videoHeight));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <h2 className="question-small">{titre}</h2>
      {image ? (
        <Apercu image={image} refaire={() => setImage(null)} send={send} />
      ) : secours ? (
        <Fichier label="Prendre la photo 📸" camera onImage={setImage} onError={setError} />
      ) : (
        <>
          <video
            ref={video}
            className={`dt-apercu ${face === 'user' ? 'is-miroir' : ''}`}
            playsInline
            muted
            autoPlay
            onLoadedData={() => setLive(true)}
          />
          <div className="dt-photo-actions">
            <button
              type="button"
              className="btn small"
              onClick={() => setFace((f) => (f === 'user' ? 'environment' : 'user'))}
            >
              Retourner
            </button>
            <button
              type="button"
              className="dt-declencheur"
              aria-label="Prendre la photo"
              disabled={!live}
              onClick={prendre}
            />
            <button type="button" className="btn small" onClick={() => setSecours(true)}>
              Ça bloque ?
            </button>
          </div>
        </>
      )}
      <Erreur text={error} />
      {!image && <Passer send={send} />}
    </>
  );
}

interface Trouvee {
  title: string;
  url: string;
}

/** Concours d’images : la galerie du téléphone, ou une recherche sur internet sans quitter le jeu. */
function Concours({ titre, send }: { titre: string; send: Send }) {
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Trouvee[] | null>(null);
  const [busy, setBusy] = useState(false);
  const garder = (url: string) => {
    setError(null);
    setImage(url);
  };

  async function chercher(event: FormEvent) {
    event.preventDefault();
    if (q.trim().length < 2 || busy) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/images-web?q=${encodeURIComponent(q.trim())}`);
      const data = (await res.json()) as { images?: Trouvee[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Recherche impossible.');
      setFound(data.images ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function prendre(url: string) {
    setBusy(true);
    reduireImage(url)
      .then(garder, (err: Error) => setError(err.message))
      .finally(() => setBusy(false));
  }

  return (
    <>
      <h2 className="question-small">{titre}</h2>
      {image ? (
        <Apercu image={image} refaire={() => setImage(null)} send={send} />
      ) : (
        <>
          <Fichier label="Ma galerie 🖼️" onImage={garder} onError={setError} />
          <form className="dt-recherche" onSubmit={(e) => void chercher(e)}>
            <input
              type="search"
              value={q}
              maxLength={80}
              aria-label="Chercher une image sur internet"
              placeholder="Ou cherchez sur internet"
              onChange={(e) => setQ(e.target.value)}
            />
            <button type="submit" className="btn" disabled={busy || q.trim().length < 2}>
              {busy ? '…' : 'Chercher'}
            </button>
          </form>
          {found && found.length === 0 && <p className="muted">Rien trouvé. Essayez un autre mot.</p>}
          {found && found.length > 0 && (
            <ul className="dt-trouvees">
              {found.map((f) => (
                <li key={f.url}>
                  <button type="button" disabled={busy} aria-label={f.title} onClick={() => prendre(f.url)}>
                    <img src={f.url} alt="" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Erreur text={error} />
          <Passer send={send} />
        </>
      )}
    </>
  );
}

function Cri({ titre, send }: { titre: string; send: Send }) {
  const { busy, error, setError, act } = useAction(send);
  const [etat, setEtat] = useState<'pret' | 'enregistre' | 'envoi'>('pret');
  const prise = useRef<VoiceRecording | null>(null);
  useEffect(() => () => prise.current?.cancel(), []);

  async function crier() {
    setError(null);
    try {
      const stream = await requestMicrophone(readMediaPrefs());
      setEtat('enregistre');
      prise.current = recordVoice(stream, SON_MS);
      const son = await prise.current.done;
      prise.current = null;
      setEtat('envoi');
      await act('son', { son });
      setEtat('pret');
    } catch {
      prise.current = null;
      setEtat('pret');
      setError('Le micro ne répond pas. Vérifiez le certificat et l’autorisation du micro.');
    }
  }

  return (
    <>
      <h2 className="question-small">{titre}</h2>
      <button
        type="button"
        className={`dt-buzz ${etat === 'enregistre' ? 'is-live' : ''}`}
        disabled={busy || etat !== 'pret' || !canUseMedia()}
        onClick={() => void crier()}
      >
        {etat === 'pret' ? 'Crier' : etat === 'enregistre' ? 'Allez-y !' : 'Envoi…'}
      </button>
      <p className="muted">
        {canUseMedia() ? 'Quatre secondes. La TV le rejouera, en pire.' : 'Le micro demande le certificat de PartyHub.'}
      </p>
      <Erreur text={error} />
      {etat === 'pret' && <Passer send={send} />}
    </>
  );
}

function Fin({ pub, me }: { pub: TourneePublic; me: TourneePrivate }) {
  return (
    <section className="player-game fade-in mdr-phone dt-phone">
      <h2>On ferme !</h2>
      <p className="big-number">{me.points} pts</p>
      {pub.album.length > 0 && (
        <>
          <h3>L’album de la soirée</h3>
          <p className="muted">Touchez une photo pour l’enregistrer. Elles disparaissent quand la salle ferme.</p>
          <ul className="dt-trouvees dt-album">
            {pub.album.map((a, i) => (
              <li key={a.url}>
                <a
                  href={a.url}
                  download={`soiree-${i + 1}.jpg`}
                  aria-label={`Enregistrer : ${a.titre}, par ${a.auteur}`}
                >
                  <img src={a.url} alt="" />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
