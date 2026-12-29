import { useContext, useEffect, useState } from 'react';
import { SonPersoContext } from '../../client/avatar-context.js';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { OutilsPublic } from '../module.js';
import { De, duree, NOM_OUTIL, NOM_TIRAGE, ROULE_MS } from './commun.js';

export function OutilsHost({ publicState, now }: HostViewProps) {
  const pub = publicState as OutilsPublic | undefined;
  const reste = useRemaining(pub?.minuteur.fin || undefined, now);
  const [sonne, buzz, tirage] = [pub?.minuteur.sonne, pub?.buzz.length, pub?.tirage?.n];
  const change = pub?.dernier;
  useEffect(() => {
    if (sonne) {
      play('buzz');
      const id = window.setTimeout(() => play('explode'), 500);
      return () => window.clearTimeout(id);
    }
  }, [sonne]);
  const sonPerso = useContext(SonPersoContext);
  const premier = pub?.buzz[0]?.nom;
  useEffect(() => {
    if (premier && !sonPerso(premier)) play('buzz');
    // Seul le changement de premier compte, pas celui de la fonction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [premier]);
  useEffect(() => {
    if (buzz && buzz > 1) play('tic');
  }, [buzz]);
  const groupe = (pub?.tirage?.groupes.length ?? 0) > 1 || pub?.tirage?.quoi === 'ordre';
  useEffect(() => {
    if (tirage && groupe) play('tada');
  }, [tirage, groupe]);
  const [n, delta] = [change?.n, change?.delta ?? 0];
  useEffect(() => {
    if (n) play(delta >= 0 ? 'pickup' : 'trombone');
  }, [n, delta]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="La boîte à outils" text="Sortez votre jeu de société." />;
  const enMarche = pub.minuteur.fin > 0;
  const affiche = enMarche ? reste : pub.minuteur.reste;

  return (
    <section className={`game-host tl db mj ou is-${pub.outil}`}>
      <p className="tl-etape">
        {NOM_OUTIL[pub.outil].e} {NOM_OUTIL[pub.outil].nom}
        {enMarche && pub.outil !== 'minuteur' && ` · ⏱️ ${duree(reste)}`}
      </p>
      {pub.outil === 'des' &&
        (pub.lancer ? <Lancer key={pub.lancer.n} pub={pub} /> : <Vide texte="Lancez les dés depuis un téléphone." />)}
      {pub.outil === 'minuteur' && (
        <>
          <p
            className={`ou-temps ${affiche === 0 ? 'is-fini' : enMarche && affiche < 10_000 ? 'is-urgent' : ''}`}
            role="timer"
          >
            {affiche === 0 ? 'Stop !' : duree(affiche)}
          </p>
          <progress className="ou-barre" max={pub.minuteur.total} value={affiche} aria-label="Temps restant" />
          {!enMarche && affiche > 0 && <p className="tl-grand">En pause</p>}
        </>
      )}
      {pub.outil === 'scores' && (
        <ol className={`ou-scores ${pub.scores.length > 6 ? 'is-serre' : ''}`}>
          {pub.scores.map((x) => (
            <li key={x.playerId} className={x.rank === 1 && x.points > 0 ? 'is-tete' : undefined}>
              <Avatar name={x.name} />
              <span>{x.name}</span>
              {pub.dernier?.nom === x.name && (
                <em key={pub.dernier.n}>{pub.dernier.delta > 0 ? `+${pub.dernier.delta}` : pub.dernier.delta}</em>
              )}
              <strong key={x.points}>{x.points}</strong>
            </li>
          ))}
        </ol>
      )}
      {pub.outil === 'buzzers' &&
        (pub.buzz.length === 0 ? (
          <Vide texte="Prêts ? Le premier qui touche son buzzer a la parole." />
        ) : (
          <>
            <span key={`o${pub.manche}`} className="ou-ondes" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <h2 key={pub.manche} className="tl-titre ou-premier">
              <Avatar name={pub.buzz[0]!.nom} /> {pub.buzz[0]!.nom}
            </h2>
            <ol className="ou-suite" start={2}>
              {pub.buzz.slice(1).map((b) => (
                <li key={b.nom}>
                  {b.nom} <small>+{(b.ecart / 1000).toFixed(2).replace('.', ',')} s</small>
                </li>
              ))}
            </ol>
          </>
        ))}
      {pub.outil === 'tirage' &&
        (pub.tirage ? (
          <div key={pub.tirage.n} className="ou-tirage">
            <p className="tl-grand">{NOM_TIRAGE[pub.tirage.quoi]}</p>
            <div className="ou-groupes">
              {pub.tirage.groupes.map((g, i) =>
                pub.tirage!.groupes.length === 1 && pub.tirage!.quoi !== 'ordre' ? (
                  <Suspense
                    key={i}
                    resultat={g[0]!}
                    piece={pub.tirage!.quoi === 'piece'}
                    noms={
                      pub.tirage!.quoi === 'nombre'
                        ? Array.from({ length: 12 }, (_, k) => String(((k * 37 + Number(g[0])) % 97) + 1))
                        : pub.scores.map((x) => x.name)
                    }
                  />
                ) : (
                  <ol key={i} className={pub.tirage!.quoi === 'ordre' ? undefined : 'is-equipe'}>
                    {g.map((nom) => (
                      <li key={nom}>
                        <Avatar name={nom} /> {nom}
                      </li>
                    ))}
                  </ol>
                ),
              )}
            </div>
          </div>
        ) : (
          <Vide texte="Un joueur, des équipes, pile ou face : choisissez sur un téléphone." />
        ))}
    </section>
  );
}

const Vide = ({ texte }: { texte: string }) => (
  <>
    <p className="si-grand" aria-hidden="true">
      <Objet e="🧰" />
    </p>
    <p className="tl-grand">{texte}</p>
  </>
);

/** Les dés sont jetés, roulent, puis montrent leur valeur. */
function Lancer({ pub }: { pub: OutilsPublic }) {
  const { faces, des, par } = pub.lancer!;
  const [roule, setRoule] = useState(true);
  useEffect(() => {
    play('roulement');
    const id = window.setTimeout(() => {
      setRoule(false);
      play('place');
    }, ROULE_MS);
    return () => window.clearTimeout(id);
  }, []);
  const total = des.reduce((a, b) => a + b, 0);
  return (
    <>
      <div className={`ou-des ${roule ? 'is-roule' : ''}`}>
        {des.map((v, i) => (
          <De key={i} rang={i} valeur={v} faces={faces} roule={roule} />
        ))}
      </div>
      <p className={`tl-grand ${roule ? '' : 'ou-resultat'}`} role="status">
        {roule ? 'Ça roule…' : `${par} fait ${total}`}
      </p>
      {pub.historique.length > 0 && (
        <p className="ou-histo">Avant : {pub.historique.map((l) => l.des.reduce((a, b) => a + b, 0)).join(' · ')}</p>
      )}
    </>
  );
}

const DEFILE_MS = 1700;

/** Un seul résultat : la pièce tourne, ou les noms défilent de plus en plus lentement avant de s’arrêter. */
function Suspense({ resultat, piece, noms }: { resultat: string; piece: boolean; noms: string[] }) {
  const [vu, setVu] = useState<string | null>(null);
  const [fini, setFini] = useState(false);
  const cle = noms.join('|');
  useEffect(() => {
    const liste = cle.split('|');
    let id = 0;
    let n = 0;
    const debut = performance.now();
    const suivant = () => {
      const passe = performance.now() - debut;
      if (passe >= DEFILE_MS || (piece && passe > 1300)) {
        setFini(true);
        play('tada');
        return;
      }
      if (!piece) {
        setVu(liste[n++ % liste.length]!);
        play('tic');
      }
      id = window.setTimeout(suivant, 60 + (passe / DEFILE_MS) ** 2 * 260);
    };
    suivant();
    return () => window.clearTimeout(id);
  }, [cle, piece]);
  if (piece)
    return (
      <>
        <span className={`ou-piece is-${resultat.toLowerCase()}`} aria-hidden="true">
          <span>PILE</span>
          <span>FACE</span>
        </span>
        <h2 className={`tl-titre ${fini ? 'ou-resultat' : 'is-attente'}`}>{fini ? resultat : '…'}</h2>
      </>
    );
  return <h2 className={`tl-titre ou-tire ${fini ? 'ou-resultat' : 'is-attente'}`}>{fini ? resultat : (vu ?? '…')}</h2>;
}
