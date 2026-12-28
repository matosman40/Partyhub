import { useEffect, useRef, type CSSProperties } from 'react';
import type { HostViewProps } from '../../client/types.js';
import { play, setMusicTension } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { Avatar, WaitingScreen } from '../../client/ui.js';
import { CADRAN, MUR, RAYON } from '../regles.js';
import { Odile } from './Odile.js';
import type { CavePublic, CaveScene } from './types.js';

export const SYMBOLES: Record<string, string> = {
  étoile: '⭐',
  lune: '🌙',
  cœur: '❤️',
  éclair: '⚡',
  crâne: '💀',
  goutte: '💧',
};

export const horloge = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function CaveHost({ publicState, now }: HostViewProps) {
  const pub = publicState as CavePublic | undefined;
  const reste = useRemaining(pub?.endsAt, now);
  const no = pub?.message.no ?? 0;
  const ton = pub?.message.ton;
  const phase = pub?.phase;
  const gagne = pub?.final?.gagne;
  const vu = useRef(no);

  useEffect(() => {
    if (no === vu.current) return;
    vu.current = no;
    if (phase === 'final') play(gagne ? 'applaudir' : 'trombone');
    else if (phase === 'ouvert') play('tada');
    else if (ton === 'bien') play('pickup');
    else if (ton === 'mal') play('buzz');
  }, [no, ton, phase, gagne]);

  const presse = phase === 'enigme' && (pub?.endsAt ?? 0) > 0 && reste < 120_000;
  useEffect(() => {
    setMusicTension(presse ? 1 : 0);
    return () => setMusicTension(0);
  }, [presse]);

  if (!pub) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Odile vous attend en bas." />;
  if (pub.phase === 'final' && pub.final) return <Fin pub={pub} fin={pub.final} />;

  const chrono = pub.phase === 'ouvert' ? pub.resteFige : reste;
  return (
    <section className={`game-host cv is-${pub.phase} is-${pub.enigme}`}>
      <header className="cv-haut">
        <ol className="cv-portes" aria-label={`Porte ${Math.min(pub.etape + 1, pub.total)} sur ${pub.total}`}>
          {Array.from({ length: pub.total }, (_, i) => {
            const ouverte = i < pub.etape || (i === pub.etape && pub.phase === 'ouvert');
            return (
              <li key={i} className={ouverte ? 'is-ouverte' : i === pub.etape ? 'is-ici' : undefined}>
                {ouverte ? <Objet e="🗝️" /> : i + 1}
              </li>
            );
          })}
        </ol>
        {chrono > 0 && <p className={`cv-chrono${presse ? ' is-court' : ''}`}>{horloge(chrono)}</p>}
      </header>

      {pub.phase === 'intro' ? (
        <div className="cv-annonce">
          <Odile visage="calme" />
          <p className="cv-bulle">{pub.message.texte}</p>
        </div>
      ) : pub.phase === 'ouvert' ? (
        <div className="cv-annonce">
          <Odile visage="clin" />
          <div>
            <h2 className="tl-titre">Porte ouverte</h2>
            <p className="cv-bulle">{pub.message.texte}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="cv-consigne">
            <h2 className="tl-titre">
              <Objet e={pub.icone} /> {pub.titre}
            </h2>
            <p>{pub.consigne}</p>
          </div>
          <div className="cv-scene">
            <Scene id={pub.enigme} s={pub.scene} />
          </div>
          <footer className="cv-bas">
            <Odile key={no} visage={!pub.message.texte ? 'calme' : pub.message.ton === 'mal' ? 'rire' : 'fachee'} />
            <div className="cv-paroles">
              {pub.message.texte && <p className="cv-bulle">{pub.message.texte}</p>}
              {pub.indices.map((t) => (
                <p key={t} className="cv-indice">
                  <strong>Indice</strong> {t}
                </p>
              ))}
            </div>
          </footer>
        </>
      )}
    </section>
  );
}

function Scene({ id, s }: { id: CavePublic['enigme']; s: CaveScene }) {
  if (id === 'noir' && s.lampes) return <Mur s={s} />;
  if (id === 'bougies' && s.bougies) {
    return (
      <ul className="cv-bougies">
        {s.bougies.map((b) => (
          <li key={b.nom} className={b.allumee ? 'is-allumee' : undefined}>
            <Bougie />
            <strong>{b.nom}</strong>
            <small>{b.allumee ? `devant ${b.souffleur}` : 'vengé'}</small>
          </li>
        ))}
      </ul>
    );
  }
  if (id === 'gardien' && s.attendus) return <Gardien s={s} />;
  if (id === 'offrandes' && s.cadres) {
    return (
      <ul className="cv-cadres">
        {s.cadres.map((c, i) => (
          <li key={i} className={c.rempli ? 'is-rempli' : undefined} data-couleur={c.couleur ?? undefined}>
            <span className="cv-toile">
              {c.url ? <img src={c.url} alt={`Offrande de ${c.auteur}`} /> : c.rempli ? null : '?'}
            </span>
            <small>{c.rempli ? `${c.couleur}, offert par ${c.auteur}` : `${c.devin} connaît la devinette`}</small>
          </li>
        ))}
      </ul>
    );
  }
  if (id === 'coffre' && s.cadran !== undefined) {
    return (
      <div className="cv-coffre">
        <Cadran v={s.cadran} />
        <div>
          <p className="cv-tourneur">
            <Avatar name={s.tourneur ?? '?'} size="lg" /> {s.tourneur} tourne
          </p>
          <p className="tl-grand">Les autres : dites « chaud » ou « froid ».</p>
          <p className="cv-crans" role="img" aria-label={`${s.rang} crans ouverts sur ${s.crans}`}>
            {Array.from({ length: s.crans ?? 3 }, (_, i) => (
              <i key={i} className={i < (s.rang ?? 0) ? 'is-ouvert' : undefined} />
            ))}
          </p>
        </div>
      </div>
    );
  }
  if (id === 'porte' && s.longueur) {
    return (
      <div className="cv-porte">
        <p className="tl-grand">« {s.devinette} »</p>
        <p
          className={`cv-mot${s.mot ? ' is-trouve' : ''}`}
          role="img"
          aria-label={s.mot ?? `Mot de ${s.longueur} lettres`}
        >
          {Array.from({ length: s.longueur }, (_, i) => (
            <span key={i}>{s.mot?.[i] ?? ''}</span>
          ))}
        </p>
        {s.mot && (
          <p className="tl-grand">
            {s.crient?.length ? `On entend ${s.crient.join(', ')}. Tous en même temps !` : 'Tous ensemble, plus fort !'}
          </p>
        )}
      </div>
    );
  }
  return null;
}

/** Le mur noir : seul ce qui est sous une lampe arrive du serveur. */
function Mur({ s }: { s: CaveScene }) {
  return (
    <div className="cv-mur" style={{ aspectRatio: MUR }}>
      {s.lampes!.map((l, i) => (
        <span
          key={l.id}
          className="cv-lampe"
          style={
            {
              left: `${l.x * 100}%`,
              top: `${l.y * 100}%`,
              height: `${RAYON * 2 * 130}%`,
              '--teinte': `${(i * 67 + 40) % 360}`,
            } as CSSProperties
          }
        >
          <small>{l.name}</small>
        </span>
      ))}
      {s.vus!.map((c) => (
        <span key={c.i} className="cv-chiffre" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}>
          {c.valeur}
          <Objet e={SYMBOLES[c.symbole] ?? '⭐'} />
        </span>
      ))}
      {s.lampes!.length === 0 && <p className="cv-noir">Il fait noir. Allumez vos lampes.</p>}
    </div>
  );
}

function Bougie() {
  return (
    <svg viewBox="0 0 80 170" aria-hidden="true">
      <path className="cv-fumee" d="M40 46q-12-12 0-22t0-22" />
      <path className="cv-flamme" d="M40 6c18 24 20 34 14 46-6 11-22 11-28 0-6-12-4-22 14-46Z" />
      <path d="M40 52v14" stroke="#120a22" strokeWidth="5" strokeLinecap="round" />
      <path d="M18 72q22-10 44 0v78H18Z" fill="#eceae3" stroke="#120a22" strokeWidth="5" strokeLinejoin="round" />
      <path d="M18 78q8 6 8 20t8-2 10 14 8-22 10-8" fill="none" stroke="#c9c4b4" strokeWidth="5" />
      <path d="M6 150h68l-8 16H14Z" fill="#ffcf3f" stroke="#120a22" strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}

function Gardien({ s }: { s: CaveScene }) {
  if (!s.passe) {
    return (
      <div className="cv-gardien">
        <img className="cv-fantome is-loin" src="/cave-odile/gaston.webp" alt="" draggable={false} />
        <div>
          <p className="tl-grand">Prenez votre téléphone à deux mains, puis touchez « Je ne bouge plus ».</p>
          {s.attendus!.length > 0 && <p className="muted">On attend {s.attendus!.join(', ')}.</p>}
        </div>
      </div>
    );
  }
  return (
    <div className="cv-gardien is-passe">
      <img className="cv-fantome" src="/cave-odile/gaston.webp" alt="" draggable={false} />
      <p className="cv-tentation" key={s.tentation}>
        {s.tentation || 'Chut.'}
      </p>
    </div>
  );
}

/** Cadran du coffre. Il tourne par le chemin le plus court. */
function Cadran({ v }: { v: number }) {
  const tours = useRef(v);
  const avant = ((tours.current % CADRAN) + CADRAN) % CADRAN;
  let ecart = v - avant;
  if (ecart > CADRAN / 2) ecart -= CADRAN;
  if (ecart < -CADRAN / 2) ecart += CADRAN;
  tours.current += ecart;
  return (
    <div className="cv-cadran" role="img" aria-label={`Cadran sur ${v}`}>
      <svg viewBox="-110 -118 220 228" aria-hidden="true">
        <circle r="106" fill="#120a22" />
        <circle r="100" fill="#4a5178" />
        <g style={{ transform: `rotate(${(-tours.current * 360) / CADRAN}deg)`, transition: 'transform .25s linear' }}>
          <circle r="86" fill="#eceae3" stroke="#120a22" strokeWidth="4" />
          {Array.from({ length: 50 }, (_, i) => (
            <path
              key={i}
              d={`M0-84V${i % 5 === 0 ? -68 : -75}`}
              transform={`rotate(${(i * 360) / 50})`}
              stroke="#120a22"
              strokeWidth={i % 5 === 0 ? 4 : 2}
            />
          ))}
          {Array.from({ length: 10 }, (_, i) => (
            <text key={i} y="-52" transform={`rotate(${i * 36})`} textAnchor="middle" fontSize="16" fontWeight="700">
              {i * 10}
            </text>
          ))}
        </g>
        <circle r="38" fill="#ffcf3f" stroke="#120a22" strokeWidth="5" />
        <text y="12" textAnchor="middle" fontSize="34" fontWeight="800" fill="#120a22">
          {v}
        </text>
        <path d="M-13-117h26L0-90Z" fill="#ff4f8b" stroke="#120a22" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function Fin({ pub, fin }: { pub: CavePublic; fin: NonNullable<CavePublic['final']> }) {
  return (
    <section className={`game-host cv is-final ${fin.gagne ? 'is-gagne' : 'is-perdu'}`}>
      <div className="cv-annonce">
        <Odile visage={fin.gagne ? 'clin' : 'rire'} />
        <div>
          <h2 className="tl-titre">{fin.gagne ? 'Dehors !' : 'Enfermés'}</h2>
          <p className="cv-bulle">{pub.message.texte}</p>
        </div>
      </div>
      <ul className="cv-bilan">
        <li>
          <strong>{horloge(fin.dureeMs)}</strong> dans la cave
        </li>
        <li>
          <strong>
            {fin.portes} / {pub.total}
          </strong>{' '}
          portes ouvertes
        </li>
        <li>
          <strong>{pub.indicesPris}</strong> indice{pub.indicesPris > 1 ? 's' : ''}
        </li>
        {fin.boulet && (
          <li>
            <strong>{fin.boulet.name}</strong> boulet, {fin.boulet.bourdes} bourde{fin.boulet.bourdes > 1 ? 's' : ''}
          </li>
        )}
      </ul>
      {fin.album.length > 0 && (
        <ul className="cv-cadres is-album">
          {fin.album.map((p) => (
            <li key={p.url} className="is-rempli" data-couleur={p.couleur}>
              <span className="cv-toile">
                <img src={p.url} alt={`Offrande de ${p.auteur}`} />
              </span>
              <small>{p.auteur}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
