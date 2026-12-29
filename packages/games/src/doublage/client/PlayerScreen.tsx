import { useEffect, useRef, useState } from 'react';
import { useWakeLock, vibrate } from '../../client/device.js';
import { canUseMedia, readMediaPrefs, requestMicrophone } from '../../client/media.js';
import type { PlayerViewProps } from '../../client/types.js';
import { Avatar, FinalScreen, WaitingScreen } from '../../client/ui.js';
import { TEXTE_MAX, TYPES_DE_SCENE } from '../module.js';
import { theme } from '../themes.js';
import type { Role } from '../scenes.js';
import { liste } from './HostScreen.js';
import { TYPES_DE_VIDEO } from './Settings.js';
import { useImages, usePosition } from './horloge.js';
import { repliqueA, type DoublagePrivate, type DoublagePublic, type Extrait, insecable } from './types.js';
import { ecouterNiveau, enregistrer, type Prise } from './voix.js';

type Send = PlayerViewProps['send'];

export function DoublagePlayer({ publicState, playerState, now, send }: PlayerViewProps) {
  const pub = publicState as DoublagePublic | undefined;
  const me = playerState as DoublagePrivate | undefined;
  const micro = useRef<MediaStream | null>(null);
  const phase = pub?.phase;
  useWakeLock(Boolean(phase) && phase !== 'final');

  const liberer = () => {
    micro.current?.getTracks().forEach((t) => t.stop());
    micro.current = null;
  };
  useEffect(() => {
    if (phase !== 'projection' && phase !== 'preparation' && phase !== 'doublage') liberer();
  }, [phase]);
  useEffect(() => liberer, []);

  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt le clap" text="Échauffez votre voix." />;
  if (pub.phase === 'prix') return <WaitingScreen title="Et le gagnant est…" text="Remise des prix à la TV." />;
  if (pub.phase === 'choix') {
    if (me.realisateur) return <Realisateur key={pub.index} genre={me.genre} send={send} />;
    return <WaitingScreen title="Le réalisateur réfléchit" text={`${pub.realisateur} choisit votre prochain rôle.`} />;
  }
  if (pub.phase === 'final' || !pub.scene) return <FinalScreen points={me.points} rank={me.rank} />;
  const { scene } = pub;

  if (pub.phase === 'vote' && me.jury) return <Vote scene={scene} me={me} send={send} />;
  if (me.role && pub.phase === 'casting')
    return <Affectation scene={scene} role={me.role} solo={pub.solo} style={pub.style} />;
  if (me.role && (pub.phase === 'projection' || pub.phase === 'preparation')) {
    return (
      <Loge
        key={pub.index}
        scene={scene}
        role={me.role}
        miens={me.roles}
        style={pub.style}
        contexte={pub.contexte}
        idees={me.idees}
        pret={me.pret}
        send={send}
        micro={micro}
        garder={(flux) => {
          liberer();
          micro.current = flux;
        }}
      />
    );
  }
  if (me.role && pub.phase === 'doublage') {
    return (
      <Prompteur
        key={pub.prise?.numero ?? 0}
        scene={scene}
        role={me.role}
        endsAt={pub.endsAt}
        now={now}
        micro={micro}
        send={send}
      />
    );
  }

  const lignes: Partial<Record<DoublagePublic['phase'], string>> = {
    doublage: 'Chut ! Ça enregistre. Votre rire sera dans le film.',
    rediffusion: 'Écoutez la TV : c’est du grand art.',
    vote: 'Le jury délibère. Ayez l’air digne.',
    palme: 'La meilleure scène repasse à la TV.',
  };
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-icone" aria-hidden="true">
        🍿
      </p>
      <h2>{scene.titre}</h2>
      <p>
        {lignes[pub.phase] ?? `Au micro : ${liste([...new Set(scene.roles.map((r) => r.name))])}. Vous êtes le jury.`}
      </p>
      <p className="muted">{me.points} points</p>
    </section>
  );
}

const nomDeScene = (id: (typeof TYPES_DE_SCENE)[number]) =>
  id === 'surprise' ? '🎲 Surprise' : id === 'ecrit' ? '📝 Répliques déjà écrites' : theme(id).label;

/** Le réalisateur choisit ce que les autres vont doubler. */
function Realisateur({ genre: depart, send }: { genre: string; send: Send }) {
  const [genre, setGenre] = useState(depart);
  const [scene, setScene] = useState<string>('surprise');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-icone" aria-hidden="true">
        🎬
      </p>
      <h2>À vous de choisir</h2>
      <label className="field db-liste">
        <span>L’extrait</span>
        <select value={genre} onChange={(e) => setGenre(e.target.value)}>
          {TYPES_DE_VIDEO.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field db-liste">
        <span>Le type de scène</span>
        <select value={scene} onChange={(e) => setScene(e.target.value)}>
          {TYPES_DE_SCENE.map((id) => (
            <option key={id} value={id}>
              {nomDeScene(id)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="tl-gros"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          void send('choisir', { genre, scene }).then((r) => {
            setBusy(false);
            if (!r.ok) setError(r.error ?? 'Refusé');
          });
        }}
      >
        Action !
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Affectation({ scene, role, solo, style }: { scene: Extrait; role: Role; solo: boolean; style: string }) {
  const moi = scene.roles.find((r) => r.role === role)!;
  return (
    <section className={`player-game fade-in tl-phone db-tel is-${role}`}>
      <p className="tl-icone" aria-hidden="true">
        🎬
      </p>
      {solo ? (
        <>
          <h2>Seul en scène</h2>
          <p>Vous jouez tout le monde, un personnage à la fois : {liste(scene.roles.map((r) => r.personnage))}.</p>
        </>
      ) : (
        <>
          <h2>Vous doublez : {moi.personnage}</h2>
          <p className="db-pastille">Votre couleur</p>
        </>
      )}
      {style && <p className="tl-secret">{style}</p>}
    </section>
  );
}

/** La loge : relire ses répliques, les changer, ouvrir le micro. */
function Loge({
  scene,
  role,
  miens: mesRoles,
  style,
  contexte,
  idees,
  pret,
  send,
  micro,
  garder,
}: {
  scene: Extrait;
  role: Role;
  miens: Role[];
  style: string;
  contexte: string;
  idees: string[];
  pret: boolean;
  send: Send;
  micro: { current: MediaStream | null };
  garder: (flux: MediaStream) => void;
}) {
  const [textes, setTextes] = useState<Record<number, string>>({});
  const [appuis, setAppuis] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const moi = scene.roles.find((r) => r.role === role)!;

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
    const miens = scene.repliques.flatMap((r, i) => (mesRoles.includes(r.role) ? [textes[i] ?? r.texte] : []));
    const res = await send('pret', { textes: miens, micro: avecMicro });
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Refusé');
  }

  if (pret) {
    return (
      <section className={`player-game fade-in tl-phone db-tel is-${role}`}>
        <p className="tl-icone" aria-hidden="true">
          🎙️
        </p>
        <h2>En place !</h2>
        <p>Tenez le téléphone près de la bouche. L’écran prend votre couleur quand c’est à vous.</p>
        <Niveau micro={micro} />
        {style && <p className="tl-secret">{style}</p>}
      </section>
    );
  }
  return (
    <section className={`player-game fade-in tl-phone db-tel is-${role}`}>
      <h2>{mesRoles.length > 1 ? 'Votre spectacle solo' : moi.personnage}</h2>
      {style && <p className="tl-secret">{style}</p>}
      <p className="muted">{contexte || 'Touchez une réplique pour la réécrire.'}</p>
      <ol className="db-texte">
        {scene.repliques.map((r, i) =>
          mesRoles.includes(r.role) ? (
            <li key={i} className={`is-moi is-${r.role}`}>
              <label>
                <span>
                  {mesRoles.length > 1 ? scene.roles.find((x) => x.role === r.role)?.personnage : 'Vous'} ·{' '}
                  {Math.max(1, Math.round((r.fin - r.debut) / 1000))} s
                </span>
                <textarea
                  rows={(textes[i] ?? r.texte).length > 62 ? 4 : 2}
                  maxLength={TEXTE_MAX}
                  value={textes[i] ?? r.texte}
                  placeholder="Inventez, ou improvisez à la prise…"
                  onChange={(e) => {
                    const { value } = e.target;
                    setTextes((t) => ({ ...t, [i]: value }));
                  }}
                />
              </label>
              <button
                type="button"
                className="btn small db-souffler"
                onClick={() => {
                  setTextes((t) => ({ ...t, [i]: idees[appuis % Math.max(1, idees.length)] ?? '' }));
                  setAppuis(appuis + 1);
                }}
              >
                Souffler
              </button>
            </li>
          ) : (
            <li key={i}>{insecable(r.texte) || '…'}</li>
          ),
        )}
      </ol>
      <button type="button" className="tl-gros db-pret" disabled={busy} onClick={() => void partir(true)}>
        Je suis prêt
      </button>
      <button type="button" className="btn small" disabled={busy} onClick={() => void partir(false)}>
        Jouer sans micro
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Essai du micro, avant la prise : on voit tout de suite si la voix passe. */
export function Niveau({ micro }: { micro: { current: MediaStream | null } }) {
  const barre = useRef<HTMLSpanElement | null>(null);
  const [entendu, setEntendu] = useState<'attente' | 'oui' | 'non'>('attente');
  const flux = micro.current;
  useEffect(() => {
    if (!flux) return;
    const depuis = performance.now();
    return ecouterNiveau(flux, (n) => {
      if (barre.current) barre.current.style.transform = `scaleX(${n.toFixed(2)})`;
      setEntendu((e) => (e === 'oui' || n > 0.12 ? 'oui' : performance.now() - depuis > 5000 ? 'non' : e));
    });
  }, [flux]);
  if (!flux) return <p className="notice">Sans micro : votre voix ne sera pas dans le film.</p>;
  return (
    <div className="db-niveau">
      <span className="db-jauge" aria-hidden="true">
        <span ref={barre} />
      </span>
      <p role="status">
        {entendu === 'oui'
          ? 'Micro branché : on vous entend.'
          : entendu === 'non'
            ? 'On n’entend rien. Parlez plus fort, ou vérifiez le micro du téléphone.'
            : 'Dites quelque chose pour tester le micro.'}
      </p>
    </div>
  );
}

/** Pendant la prise : l’écran entier dit s’il faut parler, se taire, ou se préparer. */
export function Prompteur({
  scene,
  role,
  endsAt,
  now,
  micro,
  send,
}: {
  scene: Extrait;
  role: Role;
  endsAt: number;
  now: number;
  micro: { current: MediaStream | null };
  send: Send;
}) {
  const position = usePosition(endsAt, now, scene.dureeMs);
  const [vue, setVue] = useState({ i: -1, suivante: -1, attente: 0, fini: false });
  const barre = useRef<HTMLSpanElement | null>(null);
  const [envoi, setEnvoi] = useState<'non' | 'cours' | 'fait' | 'rate'>('non');

  useImages(true, () => {
    const p = position();
    const i = repliqueA(scene.repliques, p);
    const suivante = scene.repliques.findIndex((r) => r.role === role && r.debut > p);
    const attente = suivante >= 0 ? Math.ceil((scene.repliques[suivante]!.debut - p) / 1000) : 0;
    const fini = p >= scene.dureeMs;
    setVue((v) => {
      if (v.i === i && v.suivante === suivante && v.attente === attente && v.fini === fini) return v;
      if (i !== v.i && i >= 0 && scene.repliques[i]!.role === role) vibrate(70);
      return { i, suivante, attente, fini };
    });
    const r = scene.repliques[i];
    if (barre.current && r) barre.current.style.transform = `scaleX(${1 - (p - r.debut) / (r.fin - r.debut)})`;
  });

  useEffect(() => {
    const flux = micro.current;
    if (!flux) return;
    let debut = position();
    let prise: Prise | null = null;
    let quitte = false;
    prise = enregistrer(flux, () => {
      debut = position();
    });
    const id = window.setInterval(() => {
      if (position() >= scene.dureeMs + 250) {
        window.clearInterval(id);
        setEnvoi('cours');
        prise?.arreter();
      }
    }, 60);
    prise.fin
      .then((dataUrl) => (quitte ? null : send('voix', { dataUrl, debut: Math.round(debut), role })))
      .then((res) => {
        if (!res) return;
        setEnvoi(res.ok ? 'fait' : 'rate');
        if (!res.ok) void send('muet');
      })
      .catch(() => {
        if (quitte) return;
        setEnvoi('rate');
        void send('muet');
      });
    return () => {
      quitte = true;
      window.clearInterval(id);
      prise?.arreter();
    };
    // Une seule prise par scène : elle commence avec cet écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enCours = scene.repliques[vue.i];
  const aMoi = enCours?.role === role;
  const prochaine = scene.repliques[vue.suivante];
  if (vue.fini) {
    return (
      <section className={`player-game tl-phone db-tel is-${role}`}>
        <p className="tl-icone" aria-hidden="true">
          🎞️
        </p>
        <h2>C’est dans la boîte</h2>
        <p>
          {envoi === 'rate'
            ? 'Votre voix n’a pas pu être envoyée. Le film passera quand même.'
            : envoi === 'fait'
              ? 'Voix envoyée. Regardez la TV.'
              : 'Le film se monte…'}
        </p>
      </section>
    );
  }
  return (
    <section className={`player-game tl-phone db-prompteur is-${role} ${aMoi ? 'is-parle' : ''}`}>
      <p className="db-incarne">{scene.roles.find((r) => r.role === role)?.personnage}</p>
      <h2 className="db-ordre" role="status">
        {aMoi
          ? 'Parlez !'
          : prochaine
            ? vue.attente <= 3
              ? `À vous dans ${vue.attente}`
              : enCours
                ? `${scene.roles.find((r) => r.role === enCours.role)!.personnage} parle`
                : 'Silence'
            : 'Plus rien à dire'}
      </h2>
      <p className="db-souffle">
        {insecable((aMoi ? enCours!.texte : prochaine?.texte) ?? '') || (prochaine || aMoi ? 'Improvisez !' : '')}
      </p>
      <span className="db-jauge" aria-hidden="true">
        <span ref={barre} />
      </span>
    </section>
  );
}

function Vote({ scene, me, send }: { scene: Extrait; me: DoublagePrivate; send: Send }) {
  const [error, setError] = useState<string | null>(null);
  const [voix, setVoix] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const autres = scene.roles.filter((r, i, tous) => r.role !== me.role && tous.findIndex((x) => x.id === r.id) === i);
  const juge = autres.length > 1;
  if (me.note !== null) {
    return (
      <section className="player-game fade-in tl-phone">
        <p className="tl-icone" aria-hidden="true">
          🏆
        </p>
        <h2>{'⭐'.repeat(me.note)}</h2>
        <p>Vote enregistré.</p>
      </section>
    );
  }
  const mots = ['Rendez l’argent', 'Bof', 'Ça se regarde', 'Très drôle', 'La palme !'];
  return (
    <section className="player-game fade-in tl-phone">
      {juge && (
        <>
          <h2>La meilleure voix ?</h2>
          <div className="db-choix" role="group" aria-label="La meilleure voix">
            {autres.map((r) => (
              <button
                key={r.role}
                type="button"
                className={`btn is-${r.role}`}
                aria-pressed={voix === r.role}
                onClick={() => setVoix(r.role)}
              >
                <Avatar name={r.name} size="lg" />
                {r.name}
              </button>
            ))}
          </div>
        </>
      )}
      <h2>
        {juge
          ? 'Et la scène ?'
          : autres.length > 0
            ? `Notez ${liste(autres.map((r) => r.name))}`
            : 'Notez-vous, honnêtement'}
      </h2>
      <div className="db-votes">
        {mots.map((mot, i) => (
          <button
            key={mot}
            type="button"
            className="btn"
            disabled={busy || (juge && !voix)}
            onClick={() => {
              setError(null);
              setBusy(true);
              void send('note', { etoiles: i + 1, ...(juge && voix ? { voix } : {}) }).then((r) => {
                setBusy(false);
                if (!r.ok) setError(r.error ?? 'Refusé');
              });
            }}
          >
            <span aria-hidden="true">{'⭐'.repeat(i + 1)}</span> {mot}
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
