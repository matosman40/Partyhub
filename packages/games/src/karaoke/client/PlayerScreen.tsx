import { useEffect, useRef, useState } from 'react';
import { parseTimeInput } from '@partyhub/shared';
import type { PlayerViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import { canUseMedia, readMediaPrefs, requestMicrophone } from '../../client/media.js';
import { useMicroEmis, type EtatMicro } from '../../client/micro-direct.js';
import { CurseursVolumes } from './Volumes.js';
import { recordVoice, type VoiceRecording } from '../../client/voice.js';
import { RAYONS, type Titre } from '../chansons.js';
import { aToucher, type KaraokeLigne } from '../paroles.js';
import { EffetsVoix } from './EffetsVoix.js';
import { Paroles, usePosition } from './Paroles.js';
import { parseSongLink, type KaraokeGenre, type KaraokeSource } from '../source.js';

interface Hit {
  source: KaraokeSource;
  videoId: string;
  title: string;
  channel: string;
  genre?: KaraokeGenre;
}

const SOURCE_LABELS: Record<KaraokeSource, string> = {
  extrait: 'Extrait de 30 s',
  dailymotion: 'Dailymotion',
  youtube: 'YouTube',
  fichier: 'Vos chansons',
};

const GENRES: Record<KaraokeGenre, string> = {
  clip: '🎬 Clip',
  chanson: '🎵 Son seul',
  instrumental: '🎤 Instrumental',
};

/** Sous le titre : l’artiste, et ce qu’on verra à l’écran. */
function detail(hit: Hit): string {
  if (hit.source === 'fichier') return SOURCE_LABELS.fichier;
  const quoi =
    hit.source === 'extrait' && hit.genre ? `${GENRES[hit.genre]}, 30 s` : `${SOURCE_LABELS[hit.source]}, entière`;
  return [hit.channel, quoi].filter(Boolean).join(' · ');
}

/** Vidéo prête à chanter, vérifiée par le serveur. La durée n’est pas toujours connue. */
interface Checked extends Hit {
  durationSec: number | null;
}

/** Réponse du serveur à la dernière recherche ou vérification de ce joueur. */
type Answer = { kind: 'search'; hits: Hit[] } | { kind: 'check'; video: Checked } | { kind: 'error'; message: string };

const STAR_LABELS = ['1 étoile', '2 étoiles', '3 étoiles', '4 étoiles', '5 étoiles'];

function formatTime(total: number): string {
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

/** Téléphone : chercher ou coller une vidéo et chanter le passage, puis noter les autres. */
export function KaraokePlayer({ publicState: pub, playerState: me, send, now }: PlayerViewProps) {
  const remaining = useRemaining(pub?.endsAt, now);
  const position = usePosition(pub?.origine, now);
  const [query, setQuery] = useState('');
  const [rayon, setRayon] = useState<string>(RAYONS[0]!.id);
  const [rayonsOuverts, setRayonsOuverts] = useState(false);
  const [link, setLink] = useState('');
  const [startText, setStartText] = useState('0:00');
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Drapeau posé quand le chanteur arrête : la voix n’est alors pas envoyée. */
  const passageStopped = useRef(false);
  const voiceRef = useRef<VoiceRecording | null>(null);
  /** Micro ouvert au geste du joueur : l’enregistrement attend que la vidéo joue sur l’écran. */
  const micRef = useRef<MediaStream | null>(null);
  const phase = pub?.phase as string | undefined;
  const enDirect = pub?.formule === 'direct';
  const singing = phase === 'sing' && Boolean(me?.isSinger) && !enDirect;
  const micro = useMicroEmis();
  const surScene = Boolean(me?.isSinger || me?.isChoeur);
  // Le micro ne reste ouvert que pour chanter.
  const { couper } = micro;
  const chante = enDirect && surScene && ['pick', 'load', 'repete', 'sing'].includes(phase ?? '');
  useEffect(() => {
    if (!chante) couper();
  }, [chante, couper]);

  function releaseMic() {
    micRef.current?.getTracks().forEach((track) => track.stop());
    micRef.current = null;
  }

  useEffect(() => {
    if (singing && micRef.current) {
      const stream = micRef.current;
      micRef.current = null;
      void record(stream);
    } else if (!['load', 'pick', 'repete', 'sing'].includes(phase ?? '')) releaseMic();
    // Vidéo refusée ou changée : retour au choix, l’enregistrement en cours est abandonné.
    if (phase === 'pick') {
      voiceRef.current?.cancel();
      releaseMic();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, singing]);
  useEffect(
    () => () => {
      voiceRef.current?.cancel();
      releaseMic();
    },
    [],
  );
  if (!pub) return null;

  const seconds = Math.ceil(remaining / 1000);

  // Recherche et vérification : le serveur répond par l’état du joueur (pending, puis answer).
  const lookup = me?.lookup as { pending: 'search' | 'check' | null; answer: Answer | null } | undefined;
  const answer = lookup?.answer ?? null;
  const hits = answer?.kind === 'search' ? answer.hits : null;
  const chosen = answer?.kind === 'check' ? answer.video : null;
  const searching = lookup?.pending === 'search';
  const checking = lookup?.pending === 'check';
  const refused = (me?.refused ?? []) as string[];
  const files = ((me?.files ?? []) as Hit[]).filter((file) => !refused.includes(file.videoId));
  // Après une vidéo refusée, la recherche d’autres versions vient du jeu : son échec n’intéresse pas le chanteur.
  const lookupError = answer?.kind === 'error' && !me?.notice ? answer.message : null;

  async function run(type: string, payload: unknown, fallback: string) {
    setBusy(true);
    setError(null);
    const result = await send(type, payload);
    setBusy(false);
    if (!result.ok) setError(result.error ?? fallback);
  }

  /** La vidéo ne se lance pas, ou n’est pas la bonne : retour au choix, sans envoyer la voix. */
  function changeSong() {
    passageStopped.current = true;
    voiceRef.current?.cancel();
    void run('changer', {}, 'Changement refusé.');
  }

  /** Le chanteur arrête son passage : le micro se coupe tout de suite, et la voix enregistrée n’est pas envoyée. */
  function abandonSong() {
    passageStopped.current = true;
    voiceRef.current?.cancel();
    void run('abandon', {}, 'Passage refusé.');
  }

  async function search(demande = query) {
    const text = demande.trim();
    if (text.length < 2) {
      setError('Tapez au moins deux caractères.');
      return;
    }
    setError(null);
    setRayonsOuverts(false);
    await run('search', { query: text }, 'La recherche ne répond pas.');
  }

  /** Vérifie la vidéo choisie avant de la proposer : un lien ou un résultat peut ne plus être lisible. */
  async function choose(song: { source: KaraokeSource; videoId: string }, startFrom: number | null) {
    setError(null);
    setStartText(formatTime(startFrom ?? 0));
    await run('check', { source: song.source, videoId: song.videoId }, 'La vérification ne répond pas.');
  }

  /** Titre d’un rayon. En direct, on cherche d’abord la chanson entière ; sinon l’extrait connu suffit. */
  function chooseTitre(titre: Titre) {
    if (titre.videoId && !enDirect) {
      void choose({ source: 'extrait', videoId: titre.videoId }, null);
      return;
    }
    const demande = `${titre.channel} ${titre.title}`.slice(0, 80);
    setQuery(demande);
    void search(demande);
  }

  function chooseFromLink() {
    const song = parseSongLink(link);
    if (!song) {
      setError('Ce lien ne ressemble pas à une vidéo Dailymotion ou YouTube.');
      return;
    }
    void choose(song, song.start);
  }

  /** Le micro est demandé au geste du joueur, puis l’écran lance la vidéo. La voix s’enregistre quand elle joue. */
  async function sing() {
    if (!chosen) return;
    const startSec = startText.trim() === '' ? 0 : parseTimeInput(startText);
    if (startSec === null) {
      setError('Indiquez le début du passage, par exemple 1:30.');
      return;
    }
    if (chosen.durationSec !== null && startSec >= chosen.durationSec) {
      setError(`Le passage doit commencer avant la fin de la vidéo (${formatTime(chosen.durationSec)}).`);
      return;
    }
    setError(null);
    passageStopped.current = false;
    if (enDirect) {
      // Le micro s'ouvre au geste du joueur. Sans lui, la chanson passe quand même : on chante à pleine voix.
      await micro.ouvrir();
      await run(
        'sing',
        {
          source: chosen.source,
          videoId: chosen.videoId,
          title: chosen.title,
          channel: chosen.channel,
          startSec,
        },
        'Passage refusé.',
      );
      return;
    }
    // Micro d'abord : un refus arrête la demande avant que le passage ne parte sur l'écran.
    let stream: MediaStream;
    try {
      if (!canUseMedia()) throw new Error('indisponible');
      stream = await requestMicrophone(readMediaPrefs());
    } catch (err) {
      const denied = err instanceof Error && err.name === 'NotAllowedError';
      setError(
        denied
          ? 'Accès au micro refusé. Autorisez-le dans les réglages du navigateur, puis réessayez.'
          : 'Micro indisponible : ouvrez PartyHub en HTTPS, certificat installé.',
      );
      return;
    }
    setBusy(true);
    releaseMic();
    micRef.current = stream;
    const started = await send('sing', {
      source: chosen.source,
      videoId: chosen.videoId,
      title: chosen.title,
      channel: chosen.channel,
      startSec,
    });
    setBusy(false);
    if (!started.ok) {
      releaseMic();
      setError(started.error ?? 'Passage refusé.');
    }
  }

  async function record(stream: MediaStream) {
    passageStopped.current = false;
    setRecording(true);
    const seconds = pub.segmentSeconds ?? 12;
    let clip: string | null = null;
    let failure = 'Enregistrement impossible.';
    try {
      const recorder = recordVoice(stream, seconds * 1000);
      voiceRef.current = recorder;
      clip = await recorder.done;
    } catch (err) {
      if (err instanceof Error) failure = err.message;
    }
    voiceRef.current = null;
    setRecording(false);
    // Arrêt pendant l’enregistrement : l’écran a déjà passé à la suite, la voix n’est pas envoyée.
    if (passageStopped.current) return;
    if (!clip) {
      // Le passage s’arrête tout de suite plutôt que d’attendre la fin du délai.
      await send('abandon', {});
      setError(`${failure} Votre passage est arrêté.`);
      return;
    }
    const sent = await send('recording', { dataUrl: clip });
    if (!sent.ok) setError(sent.error ?? 'Enregistrement refusé.');
  }

  if (pub.phase === 'ready') {
    return <p className="notice">Le karaoké commence bientôt : l’ordre de passage arrive sur l’écran principal.</p>;
  }

  if (pub.phase === 'final') {
    return (
      <section className="karaoke-play fade-in">
        <h2>Partie terminée</h2>
        {me?.rank && (
          <p className="notice">
            Vous êtes {me.rank}ᵉ · {me.points ?? 0} points
          </p>
        )}
      </section>
    );
  }

  /** Chanter avec le chanteur : proposé tant qu’il reste un micro. */
  const placeLibre = enDirect && !surScene && (pub.choeur?.length ?? 0) + 1 < (pub.micros ?? 1);
  const rejoindre = placeLibre && (
    <button
      type="button"
      className="btn primary"
      disabled={busy}
      onClick={() =>
        void (async () => {
          if (await micro.ouvrir()) await run('rejoindre', {}, 'Micro déjà pris.');
        })()
      }
    >
      🎤 Je chante aussi
    </button>
  );
  const enScene = (
    <section className="karaoke-play fade-in">
      <h2 className="karaoke-title">{pub.phase === 'sing' ? 'Chantez !' : 'Tenez-vous prêt'}</h2>
      <EtatDuMicro etat={micro.etat} erreur={micro.erreur} ouvrir={() => void micro.ouvrir()} />
      <LignesPhone me={me} ecoule={position} chante={pub.phase === 'sing'} send={send} />
      <EffetsVoix choisi={me?.effet ?? 'normal'} choisir={(effet) => void run('effet', { effet }, 'Effet refusé.')} />
      <CurseursVolumes volumes={pub.volumes} envoyer={(v) => void run('volumes', v, 'Volume refusé.')} />
      {me?.isSinger && pub.phase === 'sing' && (
        <button type="button" className="btn" disabled={busy} onClick={() => void run('terminer', {}, 'Refusé.')}>
          J’ai fini : passer aux notes
        </button>
      )}
      {me?.isSinger && (
        <button type="button" className="link-btn" disabled={busy} onClick={changeSong}>
          Changer de chanson
        </button>
      )}
      {me?.isSinger && pub.phase === 'load' && (
        <button
          type="button"
          className="link-btn"
          disabled={busy}
          onClick={() => void run('commencer', {}, 'Lancement refusé.')}
        >
          La musique joue déjà : commencer
        </button>
      )}
      {me?.isChoeur && (
        <button type="button" className="link-btn" disabled={busy} onClick={() => void run('quitter', {}, 'Refusé.')}>
          Reposer le micro
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
  if (
    enDirect &&
    ((me?.isChoeur && ['pick', 'load', 'repete', 'sing'].includes(pub.phase)) ||
      (me?.isSinger && ['load', 'sing'].includes(pub.phase)))
  ) {
    return enScene;
  }

  if (pub.phase === 'pick') {
    if (!me?.isSinger) {
      return (
        <section className="karaoke-play fade-in">
          <h2 className="karaoke-title">{pub.singerName} choisit sa chanson</h2>
          {rejoindre || <p className="muted small">Préparez-vous à chanter le prochain passage.</p>}
          {micro.erreur && <p className="error">{micro.erreur}</p>}
          <p className="karaoke-count">{seconds} s</p>
        </section>
      );
    }

    return (
      <section className="karaoke-play fade-in">
        <h2 className="karaoke-title">À vous de chanter</h2>
        <p className="karaoke-count">{seconds} s pour choisir</p>
        {me?.notice && (
          <p className="notice" role="status">
            {me.notice}
          </p>
        )}

        {chosen && (
          <div className="karaoke-chosen">
            <p>
              <strong>{chosen.title}</strong>
              {chosen.channel && <span className="muted small"> · {chosen.channel}</span>}
            </p>
            {chosen.source === 'extrait' ? (
              <p className="muted small">
                Extrait de 30 secondes : il passe une fois pour l’écouter et caler les paroles, puis vous chantez.
              </p>
            ) : (
              <>
                <p className="muted small">
                  {chosen.durationSec === null
                    ? 'Changez le début si vous préférez un autre moment de la chanson.'
                    : `Durée : ${formatTime(chosen.durationSec)}`}
                </p>
                <label className="field">
                  <span>
                    {enDirect ? 'Commencer à (0:00 = depuis le début)' : 'Début du passage (1:30, par exemple)'}
                  </span>
                  <input value={startText} maxLength={10} onChange={(e) => setStartText(e.target.value)} />
                </label>
              </>
            )}
            <button type="button" className="btn primary" disabled={busy || checking} onClick={() => void sing()}>
              {enDirect ? '🎤 Je chante !' : 'Je chante ce passage'}
            </button>
            <p className="muted small">
              {enDirect
                ? 'Le micro s’ouvre quand vous appuyez : votre voix sortira de la TV.'
                : 'Le micro s’active au moment où vous appuyez. Le passage joue sur l’écran.'}
            </p>
          </div>
        )}

        <form
          className="karaoke-search"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <label className="field">
            <span>Chanson à chercher</span>
            <input
              value={query}
              maxLength={80}
              placeholder="Artiste ou titre"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button type="submit" className="btn" disabled={searching || checking || busy}>
            {searching ? 'Recherche…' : 'Chercher'}
          </button>
        </form>

        {hits && hits.length === 0 && <p className="muted small">Aucun résultat. Essayez d’autres mots.</p>}
        {hits && hits.length > 0 && (
          <ul className="karaoke-hits">
            {hits.map((hit) => (
              <li key={hit.videoId}>
                <button
                  type="button"
                  className={`choice-btn ${chosen?.videoId === hit.videoId ? 'selected' : ''}`}
                  disabled={checking}
                  onClick={() => void choose(hit, null)}
                >
                  <span className="karaoke-hit-title">{hit.title}</span>
                  <span className="muted small">{detail(hit)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {hits && !searching && !rayonsOuverts && (
          <button type="button" className="link-btn" onClick={() => setRayonsOuverts(true)}>
            Revoir la liste des chansons
          </button>
        )}

        {enDirect && hits && hits.length > 0 && !hits.some((hit) => hit.source === 'youtube') && (
          <p className="muted small">
            Pour chercher des chansons entières, ajoutez une clé YouTube gratuite : Administration → Système.
          </p>
        )}

        {!chosen && !hits && files.length > 0 && (
          <>
            <h3 className="karaoke-title">Vos chansons</h3>
            <ul className="karaoke-hits" aria-label="Vos chansons de karaoké">
              {files.map((file) => (
                <li key={file.videoId}>
                  <button
                    type="button"
                    className="choice-btn"
                    disabled={checking || busy}
                    onClick={() => void choose(file, null)}
                  >
                    <span className="karaoke-hit-title">{file.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {((!chosen && !hits && !searching) || rayonsOuverts) && (
          <>
            <div className="karaoke-rayons" role="group" aria-label="Rayons de chansons">
              {RAYONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`btn small ${rayon === r.id ? 'primary' : ''}`}
                  aria-pressed={rayon === r.id}
                  onClick={() => setRayon(r.id)}
                >
                  {r.nom}
                </button>
              ))}
            </div>
            <ul className="karaoke-hits karaoke-tubes" aria-label="Chansons prêtes à chanter">
              {(RAYONS.find((r) => r.id === rayon) ?? RAYONS[0]!).titres
                .filter((titre) => !titre.videoId || !refused.includes(titre.videoId))
                .map((titre) => (
                  <li key={`${titre.channel}-${titre.title}`}>
                    <button
                      type="button"
                      className="choice-btn"
                      disabled={checking || busy}
                      onClick={() => chooseTitre(titre)}
                    >
                      <span className="karaoke-hit-title">{titre.title}</span>
                      <span className="muted small">{titre.channel}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}

        <details>
          <summary className="muted small">Coller un lien YouTube ou Dailymotion</summary>
          <form
            className="karaoke-search"
            onSubmit={(e) => {
              e.preventDefault();
              chooseFromLink();
            }}
          >
            <label className="field">
              <span>Lien de la vidéo</span>
              <input value={link} placeholder="https://…" onChange={(e) => setLink(e.target.value)} />
            </label>
            <button type="submit" className="btn" disabled={checking || busy}>
              {checking ? 'Vérification…' : 'Vérifier'}
            </button>
          </form>
        </details>
        <button
          type="button"
          className="link-btn"
          disabled={busy}
          onClick={() => void run('passer', {}, 'Tour non passé.')}
        >
          Je passe mon tour
        </button>

        {(error ?? lookupError) && (
          <p className="error" role="alert">
            {error ?? lookupError}
          </p>
        )}
      </section>
    );
  }

  if (pub.phase === 'load') {
    if (!me?.isSinger) {
      return (
        <section className="karaoke-play fade-in">
          <h2 className="karaoke-title">{pub.singerName} va chanter</h2>
          <p className="muted small">La chanson se lance sur l’écran principal.</p>
          {rejoindre}
        </section>
      );
    }
    return (
      <section className="karaoke-play fade-in">
        <h2 className="karaoke-title">Regardez l’écran</h2>
        <p className="notice">La chanson se lance. L’enregistrement démarre tout seul quand c’est à vous.</p>
        <button type="button" className="btn" disabled={busy} onClick={changeSong}>
          Rien ne se lance : changer de chanson
        </button>
        <button
          type="button"
          className="link-btn"
          disabled={busy}
          onClick={() => void run('commencer', {}, 'Lancement refusé.')}
        >
          La musique joue déjà : commencer
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  const paroles = (me?.paroles ?? []) as KaraokeLigne[];
  const decalage = (me?.decalage ?? null) as number | null;
  const ecoule = position;

  if (pub.phase === 'repete') {
    if (!me?.isSinger) {
      return (
        <section className="karaoke-play fade-in">
          <h2 className="karaoke-title">Première écoute</h2>
          <p className="muted small">{pub.singerName} chante juste après.</p>
          <p className="karaoke-count">{seconds} s</p>
        </section>
      );
    }
    return (
      <section className="karaoke-play fade-in">
        <h2 className="karaoke-title">{paroles.length > 0 ? 'Touchez la phrase que vous entendez' : 'Écoutez'}</h2>
        <p className="karaoke-count">
          {decalage === null ? `À vous dans ${seconds} s` : `Paroles calées ✔ · à vous dans ${seconds} s`}
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={() => void run('chanter', {}, 'Lancement refusé.')}
        >
          Je chante maintenant
        </button>
        {paroles.length > 0 ? (
          <ul className="karaoke-lignes" aria-label="Paroles">
            {aToucher(paroles).map(({ n, texte, refrain }) => (
              <li key={n}>
                <button
                  type="button"
                  className={refrain ? 'is-refrain' : ''}
                  onClick={() => void send('caler', { ligne: n })}
                >
                  {texte}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="notice">Pas de paroles pour cette version. Retenez bien : c’est vous juste après.</p>
        )}
        <button type="button" className="link-btn" disabled={busy} onClick={changeSong}>
          Changer de chanson
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  if (pub.phase === 'sing') {
    if (me?.isSinger) {
      return (
        <section className="karaoke-play fade-in">
          <h2 className="karaoke-title">Chantez !</h2>
          <p className="karaoke-count">{recording ? `Enregistrement en cours · ${seconds} s` : 'Préparation'}</p>
          {paroles.length > 0 && decalage !== null && <Paroles lignes={paroles} decalage={decalage} ecoule={ecoule} />}
          {paroles.length > 0 && decalage === null && (
            <ul className="karaoke-lignes is-lecture" aria-label="Paroles">
              {aToucher(paroles).map(({ n, texte }) => (
                <li key={n}>{texte}</li>
              ))}
            </ul>
          )}
          <button type="button" className="link-btn" disabled={busy} onClick={abandonSong}>
            {recording ? 'Arrêter mon passage' : 'Je ne peux pas chanter, passer mon tour'}
          </button>
          <button type="button" className="link-btn" disabled={busy} onClick={changeSong}>
            Changer de chanson
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>
      );
    }
    return (
      <section className="karaoke-play fade-in">
        <h2 className="karaoke-title">{pub.singerName} chante</h2>
        <p className="muted small">Chantez avec l’écran principal, votre tour viendra.</p>
        {rejoindre}
        {micro.erreur && <p className="error">{micro.erreur}</p>}
        {!enDirect && <p className="karaoke-count">{seconds} s</p>}
      </section>
    );
  }

  if (pub.phase === 'replay') {
    return (
      <section className="karaoke-play fade-in">
        <h2 className="karaoke-title">{pub.singerName}</h2>
        <p className="notice">Écoutez le rejeu sur l’écran principal.</p>
      </section>
    );
  }

  if (pub.phase === 'vote') {
    if (surScene) {
      return (
        <section className="karaoke-play fade-in">
          <h2 className="karaoke-title">À vous les notes</h2>
          <p className="notice">Les autres joueurs notent votre passage.</p>
        </section>
      );
    }
    const rated = me?.myRating !== null && me?.myRating !== undefined;
    return (
      <section className="karaoke-play fade-in">
        <h2 className="karaoke-title">Notez {pub.singerName}</h2>
        <div className="karaoke-stars" role="group" aria-label="Note de 1 à 5 étoiles">
          {[1, 2, 3, 4, 5].map((stars) => (
            <button
              key={stars}
              type="button"
              className={`karaoke-star ${me?.myRating === stars ? 'selected' : ''}`}
              aria-label={STAR_LABELS[stars - 1]}
              aria-pressed={me?.myRating === stars}
              disabled={busy || rated}
              onClick={() => void run('rate', { stars }, 'Note refusée.')}
            >
              ★
            </button>
          ))}
        </div>
        {rated && <p className="notice">Note enregistrée ✔</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  // Révélation
  const gained = me?.gained ?? 0;
  return (
    <section className="karaoke-play fade-in">
      <h2 className="karaoke-title">{pub.singerName}</h2>
      {pub.average !== null && pub.average !== undefined && (
        <p className="karaoke-count">Moyenne : {Number(pub.average).toFixed(1).replace('.', ',')} sur 5</p>
      )}
      <p className="notice">
        {pub.abandoned
          ? me?.isSinger
            ? 'Pas de chanson cette fois. Aucun point.'
            : `${pub.singerName} ne chante pas cette fois. Aucun point.`
          : me?.isSinger
            ? gained > 0
              ? `+${gained} points pour votre passage`
              : 'Pas de note pour votre passage cette fois'
            : gained > 0
              ? `${pub.singerName} gagne ${gained} points`
              : 'Aucun point pour ce passage'}
      </p>
      {me?.rank && <p className="muted small">Vous êtes {me.rank}ᵉ</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

const MICROS: Record<EtatMicro, string> = {
  coupe: '🔇 Micro coupé',
  demande: '🎤 Autorisez le micro…',
  attente: '🎤 Connexion à la TV…',
  direct: '🔴 En direct sur la TV',
  panne: '⚠️ La TV ne reçoit pas votre micro',
};

function EtatDuMicro({ etat, erreur, ouvrir }: { etat: EtatMicro; erreur: string | null; ouvrir: () => void }) {
  return (
    <div className={`karaoke-micro is-${etat}`}>
      <p role="status">{MICROS[etat]}</p>
      {etat === 'direct' && <p className="muted small">Tenez le téléphone près de la bouche, loin de la TV.</p>}
      {etat === 'panne' && (
        <p className="muted small">Touchez « Ouvrir le micro » pour réessayer. Chantez fort en attendant !</p>
      )}
      {(etat === 'coupe' || etat === 'panne') && (
        <button type="button" className="btn" onClick={ouvrir}>
          Ouvrir le micro
        </button>
      )}
      {erreur && (
        <p className="error" role="alert">
          {erreur}
        </p>
      )}
    </div>
  );
}

/** Paroles sur le téléphone du chanteur : la phrase en cours, et de quoi les remettre d’accord avec la musique. */
function LignesPhone({
  me,
  ecoule,
  chante,
  send,
}: {
  me: PlayerViewProps['playerState'];
  ecoule: number;
  chante: boolean;
  send: PlayerViewProps['send'];
}) {
  const lignes = (me?.paroles ?? []) as KaraokeLigne[];
  if (lignes.length === 0) {
    return (
      <p className="muted small" role="status">
        {me?.parolesCherchees ? 'Paroles introuvables pour cette chanson.' : 'Recherche des paroles…'}
      </p>
    );
  }
  if (!chante) return <p className="notice">Paroles prêtes ✔</p>;
  const decalage = me?.decalage as number | null | undefined;
  return (
    <>
      {decalage !== null && decalage !== undefined && (
        <Paroles lignes={lignes} decalage={decalage} ecoule={ecoule} grandes />
      )}
      <div className="karaoke-calage" role="group" aria-label="Avancer ou retarder les paroles">
        <button type="button" className="btn" onClick={() => void send('decaler', { ms: -500 })}>
          Trop en avance
        </button>
        <button type="button" className="btn" onClick={() => void send('decaler', { ms: 500 })}>
          Trop en retard
        </button>
      </div>
      <details className="karaoke-caler">
        <summary>Paroles décalées ? Touchez la phrase que vous entendez</summary>
        <ul className="karaoke-lignes" aria-label="Paroles">
          {lignes.map((l, n) =>
            l.texte ? (
              <li key={n}>
                <button type="button" onClick={() => void send('caler', { ligne: n })}>
                  {l.texte}
                </button>
              </li>
            ) : null,
          )}
        </ul>
        {me?.autresParoles && (
          <button type="button" className="btn" onClick={() => void send('autres-paroles', {})}>
            Ce ne sont pas les bonnes paroles
          </button>
        )}
      </details>
      <button type="button" className="link-btn" onClick={() => void send('paroles-tv', { oui: !me?.parolesTv })}>
        {me?.parolesTv ? 'Cacher les paroles sur la TV' : 'Montrer les paroles sur la TV'}
      </button>
    </>
  );
}
