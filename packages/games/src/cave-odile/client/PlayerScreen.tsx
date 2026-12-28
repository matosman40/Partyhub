import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { play, unlockAudio } from '../../client/audio.js';
import { useWakeLock, vibrate } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { canUseMedia, deviceReady, readMediaPrefs, requestCamera } from '../../client/media.js';
import { motionToAsk, requestMotionAccess, useMicLevel, useMotionFeed } from '../../client/sensors.js';
import { WaitingScreen } from '../../client/ui.js';
import {
  BRUIT,
  CADRAN,
  COULEURS,
  CRI,
  DERIVE,
  SECOUSSE,
  SOUFFLE,
  SOUFFLE_MS,
  couleurDominante,
  type Couleur,
} from '../regles.js';
import { horloge } from './HostScreen.js';
import type { CavePrivate, CavePublic } from './types.js';

type Send = PlayerViewProps['send'];

export function CavePlayer({ publicState, playerState, now, send }: PlayerViewProps) {
  const pub = publicState as CavePublic | undefined;
  const me = playerState as CavePrivate | undefined;
  const reste = useRemaining(pub?.endsAt, now);
  const [error, setError] = useState<string | null>(null);
  useWakeLock(pub !== undefined && pub.phase !== 'final' && pub.phase !== 'ready');
  const etape = pub?.etape;
  useEffect(() => setError(null), [etape]);
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Prenez une petite laine" text="La cave est fraîche." />;
  if (pub.phase === 'final') {
    return (
      <WaitingScreen title={me.gagne ? 'Vous êtes dehors !' : 'Vous êtes toujours en bas'} text={pub.message.texte} />
    );
  }
  if (pub.phase === 'intro') {
    return (
      <section className="player-game tl-phone cv-tel fade-in">
        <h2>La Cave d’Odile</h2>
        <p>Regardez la TV. Votre téléphone saura des choses que les autres ignorent : lisez-les à voix haute.</p>
        <Autoriser />
      </section>
    );
  }
  if (pub.phase === 'ouvert') return <WaitingScreen title="Porte ouverte !" text={pub.message.texte} />;

  const envoyer: Send = async (type, payload) => {
    const res = await send(type, payload);
    // Les envois en continu ne doivent ni effacer ni répéter un message.
    if (type !== 'lampe' && type !== 'cadran') setError(res.ok ? null : (res.error ?? 'Action refusée'));
    return res;
  };
  return (
    <section className="player-game tl-phone cv-tel" key={pub.etape}>
      <p className="tl-secret">
        {pub.titre}
        {pub.endsAt > 0 && ` · ${horloge(reste)}`}
      </p>
      <Enigme pub={pub} me={me} send={envoyer} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {pub.indices.map((t) => (
        <p key={t} className="cv-indice">
          <strong>Indice</strong> {t}
        </p>
      ))}
      <Indice pris={pub.indices.length} chrono={pub.endsAt > 0} send={envoyer} />
    </section>
  );
}

function Enigme({ pub, me, send }: { pub: CavePublic; me: CavePrivate; send: Send }) {
  if (me.pistes) return <Noir pistes={me.pistes} send={send} />;
  if (me.bougies) return <Bougies me={me} send={send} />;
  if (me.pret !== undefined) return <Gardien pret={me.pret} passe={pub.scene.passe === true} send={send} />;
  if (me.devinettes) return <Offrandes devinettes={me.devinettes} send={send} />;
  if (me.tourne !== undefined) {
    return me.tourne ? (
      <Tourneur key={pub.scene.rang} depart={pub.scene.cadran ?? 0} chaleur={me.chaleur ?? null} send={send} />
    ) : (
      <Ecoute chaleur={me.chaleur ?? 0} tourneur={pub.scene.tourneur ?? ''} />
    );
  }
  if (me.lettres) return <Porte pub={pub} me={me} send={send} />;
  return null;
}

/** Ce que ce téléphone est seul à savoir. */
function Secret({ children }: { children: ReactNode }) {
  return (
    <div className="cv-secret">
      <small>Vous seul le savez</small>
      {children}
    </div>
  );
}

function Autoriser() {
  const [demande, setDemande] = useState(motionToAsk);
  if (!demande) return null;
  return (
    <button
      type="button"
      className="tl-gros"
      onClick={() => {
        unlockAudio();
        void requestMotionAccess().then(() => setDemande(false));
      }}
    >
      Autoriser le mouvement
    </button>
  );
}

function Indice({ pris, chrono, send }: { pris: number; chrono: boolean; send: Send }) {
  const [sur, setSur] = useState(false);
  useEffect(() => {
    if (!sur) return undefined;
    const id = window.setTimeout(() => setSur(false), 5000);
    return () => window.clearTimeout(id);
  }, [sur]);
  if (pris >= 3) return null;
  const label = pris === 2 ? 'Odile ouvre la porte à votre place' : 'Un indice';
  return (
    <button
      type="button"
      className="btn small cv-demande"
      onClick={() => {
        if (!sur) return setSur(true);
        setSur(false);
        void send('indice', {});
      }}
    >
      {sur ? `Sûr ?${chrono ? ' Une minute en moins.' : ' Touchez encore.'}` : label}
    </button>
  );
}

/* ---- 1. Le noir ---- */

const borne = (v: number) => Math.min(1, Math.max(0, v));

function Noir({ pistes, send }: { pistes: string[]; send: Send }) {
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 });
  const [doigt, setDoigt] = useState(false);
  const [code, setCode] = useState('');
  const envoi = useRef({ t: 0, x: -1, y: -1 });
  const sender = useRef(send);
  useEffect(() => {
    sender.current = send;
  });

  // Quatre envois par seconde suffisent : la TV fait glisser le halo entre deux.
  useEffect(() => {
    const id = window.setInterval(() => {
      const e = envoi.current;
      if (Math.hypot(e.x - posRef.current.x, e.y - posRef.current.y) < 0.012) return;
      Object.assign(e, posRef.current);
      void sender.current('lampe', { x: posRef.current.x, y: posRef.current.y });
    }, 250);
    return () => window.clearInterval(id);
  }, []);
  const posRef = useRef(pos);
  const bouger = (x: number, y: number) => {
    posRef.current = { x: borne(x), y: borne(y) };
    setPos(posRef.current);
  };
  const { signal, recalibrate } = useMotionFeed(!doigt, (f) => {
    if (!doigt) bouger(0.5 + f.tilt.x * 0.75, 0.5 + f.tilt.y * 0.75);
  });
  const toucher = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && e.buttons === 0 && e.pointerType === 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    setDoigt(true);
    bouger((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };

  return (
    <>
      <div className="cv-pad" onPointerDown={toucher} onPointerMove={toucher}>
        <i style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%` }} />
        <span>
          {doigt || signal === 'no' ? 'Glissez le doigt pour éclairer' : 'Inclinez le téléphone pour éclairer'}
        </span>
      </div>
      <Autoriser />
      {signal === 'yes' && (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            setDoigt(false);
            recalibrate();
          }}
        >
          Recentrer la lampe
        </button>
      )}
      <Secret>
        {pistes.map((p) => (
          <p key={p}>{p}</p>
        ))}
        {pistes.length === 0 && <p>Rien. Mais vous avez une lampe.</p>}
      </Secret>
      <form
        className="cv-saisie"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (code.length === 4) void send('code', { valeur: code }).then(() => setCode(''));
        }}
      >
        <input
          aria-label="Code du cadenas, quatre chiffres"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        <button type="submit" className="btn primary" disabled={code.length !== 4}>
          Ouvrir
        </button>
      </form>
    </>
  );
}

/* ---- 2. Les six maris ---- */

function Bougies({ me, send }: { me: CavePrivate; send: Send }) {
  const [choix, setChoix] = useState<number | null>(null);
  const cible = me.bougies!.find((b) => b.i === choix && b.allumee);
  return (
    <>
      <Secret>
        {me.histoires!.map((h) => (
          <p key={h}>{h}</p>
        ))}
        {me.histoires!.length === 0 && <p>Rien. Écoutez les autres.</p>}
      </Secret>
      {cible ? (
        <Souffle
          key={cible.i}
          nom={cible.nom}
          annuler={() => setChoix(null)}
          souffler={() => {
            setChoix(null);
            void send('souffler', { i: cible.i });
          }}
        />
      ) : (
        <>
          <p>Vos bougies. Touchez celle d’un mari tué, puis soufflez.</p>
          <div className="cv-choix">
            {me.bougies!.map((b) => (
              <button key={b.i} type="button" disabled={!b.allumee} onClick={() => setChoix(b.i)}>
                {b.nom}
                <small>{b.allumee ? 'allumée' : 'soufflée'}</small>
              </button>
            ))}
          </div>
          {me.bougies!.length === 0 && <p className="muted">Aucune bougie devant vous.</p>}
        </>
      )}
    </>
  );
}

/** Jauge qui monte tant que `actif` est vrai, puis appelle `fini` une seule fois. */
function useJauge(actif: boolean, ms: number, fini: () => void): number {
  const [part, setPart] = useState(0);
  const cumul = useRef(0);
  const fait = useRef(false);
  const fin = useRef(fini);
  useEffect(() => {
    fin.current = fini;
  });
  useEffect(() => {
    if (!actif) return undefined;
    const id = window.setInterval(() => {
      cumul.current += 50;
      setPart(Math.min(1, cumul.current / ms));
      if (cumul.current >= ms && !fait.current) {
        fait.current = true;
        fin.current();
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [actif, ms]);
  return part;
}

function Souffle({ nom, souffler, annuler }: { nom: string; souffler: () => void; annuler: () => void }) {
  const { status, level } = useMicLevel(true);
  const [appui, setAppui] = useState(false);
  const part = useJauge(level >= SOUFFLE || appui, SOUFFLE_MS, () => {
    vibrate(60);
    souffler();
  });
  const sansMicro = status !== 'ready' && status !== 'starting';
  return (
    <>
      <h2>{sansMicro ? `Éteignez ${nom}` : `Soufflez sur ${nom}`}</h2>
      <div className="cv-jauge" aria-hidden="true">
        <i style={{ transform: `scaleX(${part})` }} />
      </div>
      <button
        type="button"
        className="tl-gros"
        onPointerDown={() => setAppui(true)}
        onPointerUp={() => setAppui(false)}
        onPointerLeave={() => setAppui(false)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setAppui(true)}
        onKeyUp={() => setAppui(false)}
      >
        {sansMicro ? 'Gardez le doigt appuyé' : 'Micro sourd ? Gardez appuyé'}
      </button>
      <button type="button" className="btn small" onClick={annuler}>
        Une autre bougie
      </button>
    </>
  );
}

/* ---- 3. Le gardien ---- */

function Gardien({ pret, passe, send }: { pret: boolean; passe: boolean; send: Send }) {
  if (passe) return <Immobile send={send} />;
  if (pret) return <h2>Ne bougez pas encore plus. On attend les autres.</h2>;
  return (
    <>
      <p>Téléphone à deux mains, coudes sur la table. Quand tout le monde est prêt, plus un geste et plus un bruit.</p>
      <button
        type="button"
        className="tl-gros"
        onClick={() => {
          unlockAudio();
          void requestMotionAccess().finally(() => void send('pret', {}));
        }}
      >
        Je ne bouge plus
      </button>
    </>
  );
}

/** Temps laissé pour s’installer avant la surveillance. */
const GRACE_MS = 1500;

function Immobile({ send }: { send: Send }) {
  const debut = useRef(performance.now());
  const pris = useRef(false);
  const repere = useRef<{ x: number; y: number } | null>(null);
  const suite = useRef(0);
  const [tient, setTient] = useState(false);
  const [micro] = useState(() => deviceReady('micro'));
  const { level } = useMicLevel(micro);

  const attraper = (raison: 'mouvement' | 'bruit' | 'lache') => {
    if (pris.current || performance.now() - debut.current < GRACE_MS) return;
    pris.current = true;
    vibrate([80, 60, 160]);
    void send('bouge', { raison });
  };
  const { signal, supported } = useMotionFeed(true, (f) => {
    if (performance.now() - debut.current < GRACE_MS) return;
    repere.current ??= { ...f.tilt };
    const derive = Math.hypot(f.tilt.x - repere.current.x, f.tilt.y - repere.current.y);
    // Deux mesures de suite : un seul sursaut du capteur ne condamne personne.
    suite.current = derive > DERIVE || (f.accel ?? 0) > SECOUSSE ? suite.current + 1 : 0;
    if (suite.current >= 2) attraper('mouvement');
  });
  const fort = useRef(0);
  useEffect(() => {
    fort.current = level >= BRUIT ? fort.current + 1 : 0;
    if (fort.current >= 4) attraper('bruit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const auDoigt = !supported || signal === 'no';
  useEffect(() => {
    if (!auDoigt || tient) return undefined;
    const id = window.setTimeout(() => attraper('lache'), 2500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auDoigt, tient]);

  if (auDoigt) {
    return (
      <>
        <h2>Gardez le doigt posé</h2>
        <button
          type="button"
          className="cv-doigt"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={() => setTient(true)}
          onPointerUp={() => {
            setTient(false);
            attraper('lache');
          }}
        >
          {tient ? 'Ne lâchez pas' : 'Ici'}
        </button>
      </>
    );
  }
  return (
    <>
      <h2 className="cv-chut">Plus un geste</h2>
      <p>{micro ? 'Ni un bruit : votre micro écoute.' : 'Gaston regarde.'}</p>
    </>
  );
}

/* ---- 4. Les offrandes ---- */

const COTE = 360;

/** Carré central d’une image : la photo à envoyer, et la couleur vue au milieu. */
function lire(source: CanvasImageSource, w: number, h: number): { image: string; couleur: Couleur | null } {
  const cote = Math.min(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = COTE;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g || cote === 0) throw new Error('Image illisible');
  g.drawImage(source, (w - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, COTE, COTE);
  const petit = document.createElement('canvas');
  petit.width = petit.height = 24;
  const p = petit.getContext('2d', { willReadFrequently: true })!;
  p.drawImage(canvas, COTE * 0.3, COTE * 0.3, COTE * 0.4, COTE * 0.4, 0, 0, 24, 24);
  return {
    image: canvas.toDataURL('image/jpeg', 0.78),
    couleur: couleurDominante(p.getImageData(0, 0, 24, 24).data),
  };
}

function Offrandes({ devinettes, send }: { devinettes: string[]; send: Send }) {
  const video = useRef<HTMLVideoElement>(null);
  const [couleur, setCouleur] = useState<Couleur | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [secours, setSecours] = useState(!canUseMedia());
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    if (!ouvert || secours) return undefined;
    let flux: MediaStream | null = null;
    let parti = false;
    requestCamera(readMediaPrefs(), 'environment').then(
      (s) => {
        flux = s;
        if (parti || !video.current) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        return video.current.play().catch(() => undefined);
      },
      () => {
        if (!parti) setSecours(true);
      },
    );
    const id = window.setInterval(() => {
      const v = video.current;
      if (!v || v.videoWidth === 0) return;
      setCouleur(lire(v, v.videoWidth, v.videoHeight).couleur);
    }, 400);
    return () => {
      parti = true;
      window.clearInterval(id);
      flux?.getTracks().forEach((t) => t.stop());
    };
  }, [ouvert, secours]);

  const offrir = async (c: Couleur, image?: string) => {
    if (occupe) return;
    setOccupe(true);
    await send('offrande', { couleur: c, ...(image ? { image } : {}) });
    setOccupe(false);
  };

  return (
    <>
      {devinettes.length > 0 && (
        <Secret>
          {devinettes.map((d) => (
            <p key={d}>{d}</p>
          ))}
          {!ouvert && (
            <p className="muted">Faites deviner la couleur, sans la dire. Quelqu’un d’autre prendra la photo.</p>
          )}
        </Secret>
      )}
      {!ouvert ? (
        <button type="button" className="tl-gros" onClick={() => setOuvert(true)}>
          Chercher une couleur
        </button>
      ) : secours ? (
        <>
          <p>Sans caméra : trouvez l’objet, montrez-le aux autres, puis touchez sa couleur.</p>
          <div className="cv-choix">
            {COULEURS.map((c) => (
              <button key={c} type="button" data-couleur={c} disabled={occupe} onClick={() => void offrir(c)}>
                {c}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="cv-viseur" data-couleur={couleur ?? undefined}>
            <video ref={video} playsInline muted autoPlay />
            <i />
          </div>
          <p role="status">{couleur ? `Je vois du ${couleur}.` : 'Approchez l’objet, remplissez le cercle.'}</p>
          <button
            type="button"
            className="tl-gros"
            disabled={!couleur || occupe}
            onClick={() => {
              const v = video.current;
              if (!v) return;
              const vue = lire(v, v.videoWidth, v.videoHeight);
              const c = vue.couleur ?? couleur;
              if (c) void offrir(c, vue.image);
            }}
          >
            Offrir à Odile
          </button>
          <button type="button" className="btn small" onClick={() => setSecours(true)}>
            La caméra bloque ?
          </button>
        </>
      )}
    </>
  );
}

/* ---- 5. Le coffre ---- */

const CHALEURS = ['Glacial', 'Froid', 'Tiède', 'Brûlant', 'Là ! Stop !'];

function Tourneur({ depart, chaleur, send }: { depart: number; chaleur: number | null; send: Send }) {
  const [v, setV] = useState(depart);
  const exact = useRef(depart);
  const vitesse = useRef(0);
  const envoye = useRef(depart);
  const sender = useRef(send);
  useEffect(() => {
    sender.current = send;
  });
  const { signal, recalibrate } = useMotionFeed(true, (f) => {
    const x = f.tilt.x;
    // Zone morte large : poser le téléphone à plat arrête le cadran.
    vitesse.current = Math.abs(x) < 0.16 ? 0 : (x - Math.sign(x) * 0.16) * 26;
  });
  const tourner = (d: number) => {
    exact.current = (exact.current + d + CADRAN) % CADRAN;
    setV(Math.round(exact.current) % CADRAN);
  };
  useEffect(() => {
    const pas = window.setInterval(() => vitesse.current !== 0 && tourner(vitesse.current * 0.05), 50);
    const envoi = window.setInterval(() => {
      const n = Math.round(exact.current) % CADRAN;
      if (n === envoye.current) return;
      envoye.current = n;
      void sender.current('cadran', { v: n });
    }, 200);
    return () => {
      window.clearInterval(pas);
      window.clearInterval(envoi);
    };
  }, []);
  const cran = (d: number) => {
    exact.current = Math.round(exact.current);
    tourner(d);
    play('tic');
    vibrate(12);
  };
  return (
    <>
      <p>{signal === 'yes' ? 'Penchez à gauche ou à droite. À plat, il s’arrête.' : 'Tournez avec les flèches.'}</p>
      <p className="cv-nombre">{v}</p>
      {chaleur !== null && <p>{CHALEURS[chaleur]}</p>}
      <div className="cv-fleches">
        {[-10, -1, 1, 10].map((d) => (
          <button key={d} type="button" className="btn" onClick={() => cran(d)}>
            {d > 0 ? `+${d}` : `−${-d}`}
          </button>
        ))}
      </div>
      <Autoriser />
      {signal === 'yes' && (
        <button type="button" className="btn small" onClick={recalibrate}>
          Remettre à plat
        </button>
      )}
      <button
        type="button"
        className="tl-gros"
        onClick={() => {
          const n = Math.round(exact.current) % CADRAN;
          envoye.current = n;
          void send('cadran', { v: n }).then((res) => (res.ok ? send('valider', {}) : res));
        }}
      >
        Ici !
      </button>
    </>
  );
}

function Ecoute({ chaleur, tourneur }: { chaleur: number; tourneur: string }) {
  useEffect(() => {
    if (chaleur >= 2) vibrate(chaleur === 4 ? [60, 40, 60, 40, 60] : 20 * chaleur);
    if (chaleur >= 3) play('tic');
  }, [chaleur]);
  return (
    <>
      <p>L’oreille contre le coffre. Guidez {tourneur} à voix haute.</p>
      <div className="cv-chaleur" data-chaleur={chaleur} role="status">
        {CHALEURS[chaleur]}
      </div>
    </>
  );
}

/* ---- 6. La dernière porte ---- */

function Porte({ pub, me, send }: { pub: CavePublic; me: CavePrivate; send: Send }) {
  const [mot, setMot] = useState('');
  if (pub.scene.mot) return <Cri mot={pub.scene.mot} crie={me.crie === true} send={send} />;
  return (
    <>
      <Secret>
        <p className="cv-lettres">
          {me.lettres!.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </p>
      </Secret>
      <p>« {pub.scene.devinette} »</p>
      <form
        className="cv-saisie"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (mot.trim().length >= 2) void send('mot', { valeur: mot.trim() }).then(() => setMot(''));
        }}
      >
        <input
          aria-label={`Le mot d’Odile, ${pub.scene.longueur} lettres`}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder={`${pub.scene.longueur} lettres`}
          maxLength={20}
          value={mot}
          onChange={(e) => setMot(e.target.value)}
        />
        <button type="submit" className="btn primary" disabled={mot.trim().length < 2}>
          Proposer
        </button>
      </form>
    </>
  );
}

function Cri({ mot, crie, send }: { mot: string; crie: boolean; send: Send }) {
  const { status, level } = useMicLevel(true);
  const dernier = useRef(0);
  const crier = () => {
    if (performance.now() - dernier.current < 900) return;
    dernier.current = performance.now();
    void send('cri', {});
  };
  useEffect(() => {
    if (level >= CRI) crier();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);
  return (
    <>
      <h2 className="cv-hurle">{mot} !</h2>
      <div className="cv-jauge" aria-hidden="true">
        <i style={{ transform: `scaleX(${Math.min(1, level / CRI)})` }} />
      </div>
      <p>{crie ? 'On vous entend. Les autres, plus fort !' : 'Hurlez, tous en même temps.'}</p>
      <button type="button" className={status === 'ready' ? 'btn small' : 'tl-gros'} onClick={crier}>
        {status === 'ready' ? 'Extinction de voix ? Touchez ici' : 'Hurler avec le doigt'}
      </button>
    </>
  );
}
