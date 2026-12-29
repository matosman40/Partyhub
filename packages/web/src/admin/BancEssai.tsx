import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MediaStage, playSfx as play, unlockAudio, type HostMedia } from '@partyhub/games/client';
import { api } from '../api.js';

type Etat = 'attente' | 'cours' | { ok: boolean; message: string };
interface Essai {
  id: string;
  nom: string;
  sert: string;
  faire: () => Promise<{ ok: boolean; message: string }>;
}

/** Au-delà, un lecteur vidéo est considéré comme bloqué. Une publicité peut passer avant. */
const VIDEO_MAX_MS = 45_000;
/** Vraies chansons : ce sont elles que YouTube refuse, pas les vidéos ordinaires. */
const VIDEOS = {
  youtube: { type: 'youtube', videoId: 'dQw4w9WgXcQ' },
  dailymotion: { type: 'dailymotion', videoId: 'x2p20ai' },
} as const;

/** Tout ce qui vient d’internet ou sort des haut-parleurs, essayé pour de vrai depuis l’écran où la page est ouverte. */
export function BancEssai() {
  const [etats, setEtats] = useState<Record<string, Etat>>({});
  const [media, setMedia] = useState<HostMedia | null>(null);
  const [enCours, setEnCours] = useState(false);
  const cle = useRef(1);
  const reponse = useRef<((r: { ok: boolean; message: string }) => void) | null>(null);

  function video(service: keyof typeof VIDEOS): Promise<{ ok: boolean; message: string }> {
    return new Promise((fini) => {
      const key = cle.current++;
      const repondre = (r: { ok: boolean; message: string }) => {
        window.clearTimeout(limite);
        reponse.current = null;
        fini(r);
        // Le temps de voir et d’entendre quelques secondes.
        window.setTimeout(() => setMedia((m) => (m?.key === key ? null : m)), r.ok ? 6000 : 0);
      };
      const limite = window.setTimeout(
        () => repondre({ ok: false, message: 'La vidéo ne démarre pas. Touchez-la, ou regardez ce qu’elle affiche.' }),
        VIDEO_MAX_MS,
      );
      reponse.current = repondre;
      setMedia({ key, source: VIDEOS[service], startSec: 20, durationSec: 15 });
    });
  }
  const serveur = (chemin: string) => () =>
    api<{ ok: boolean; message: string }>(chemin, { method: 'POST' }).catch((e: Error) => ({
      ok: false,
      message: e.message,
    }));
  const cleDe = (env: string) => serveur(`/api/admin/server-settings/${env}/essai`);

  const essais: Essai[] = [
    {
      id: 'son',
      nom: 'Sons du jeu',
      sert: 'Vous devez entendre des applaudissements.',
      faire: async () => {
        unlockAudio();
        play('applaudir');
        return { ok: true, message: 'Applaudissements lancés. Rien entendu ? Vérifiez le volume et le bouton 🔊.' };
      },
    },
    { id: 'yt', nom: 'Vidéo YouTube', sert: 'Karaoké', faire: () => video('youtube') },
    { id: 'dm', nom: 'Vidéo Dailymotion', sert: 'Karaoké', faire: () => video('dailymotion') },
    { id: 'paroles', nom: 'Paroles', sert: 'Karaoké', faire: serveur('/api/admin/essai/paroles') },
    { id: 'chansons', nom: 'Recherche de chansons', sert: 'Karaoké', faire: serveur('/api/admin/essai/chansons') },
    {
      id: 'cloudflare',
      nom: 'Adresse Cloudflare',
      sert: 'Invités, micro, YouTube',
      faire: serveur('/api/admin/essai/cloudflare'),
    },
    { id: 'k-yt', nom: 'Clé YouTube', sert: 'Recherche du karaoké', faire: cleDe('YOUTUBE_API_KEY') },
    { id: 'k-gif', nom: 'Clé Klipy', sert: 'GIF', faire: cleDe('KLIPY_API_KEY') },
    { id: 'k-son', nom: 'Clé Freesound', sert: 'Bruitages', faire: cleDe('FREESOUND_API_KEY') },
    { id: 'k-film', nom: 'Clé TMDB', sert: 'Films et acteurs', faire: cleDe('TMDB_API_KEY') },
    { id: 'k-voix', nom: 'Clé ElevenLabs', sert: 'Voix du présentateur', faire: cleDe('ELEVENLABS_API_KEY') },
  ];

  async function lancer(e: Essai) {
    setEtats((v) => ({ ...v, [e.id]: 'cours' }));
    const r = await e.faire();
    setEtats((v) => ({ ...v, [e.id]: r }));
  }
  async function toutLancer() {
    setEnCours(true);
    // Débloque le son au geste : les essais suivants n’en ont plus.
    unlockAudio();
    for (const e of essais) await lancer(e);
    setEnCours(false);
  }

  return (
    <div className="stack">
      <p className="muted small">
        Ouvrez cette page sur l’écran qui servira le soir même : une vidéo peut marcher sur le téléphone et pas sur la
        TV. Pour le micro, la caméra et le mouvement : <Link to="/test-appareils">essai des appareils</Link>.
      </p>
      <button type="button" className="btn primary" disabled={enCours} onClick={() => void toutLancer()}>
        {enCours ? 'Essais en cours…' : 'Tout tester'}
      </button>
      {media && (
        <div className="banc-video">
          <MediaStage
            media={media}
            active
            kind="film"
            picture
            replayable={false}
            onPlaying={(_key, certain) =>
              reponse.current?.(
                certain
                  ? { ok: true, message: 'La vidéo joue.' }
                  : { ok: false, message: 'Le lecteur complet ne se charge pas. Voyez-vous quand même la vidéo ?' },
              )
            }
            onRefused={(_key, code) =>
              reponse.current?.({
                ok: false,
                message: `Vidéo refusée${code ? ` (code ${code})` : ''}.${
                  code === 150 || code === 101
                    ? ' Ouvrez l’accès Cloudflare : YouTube refuse les chansons sur une adresse locale.'
                    : ''
                }`,
              })
            }
          />
        </div>
      )}
      <ul className="banc-essai">
        {essais.map((e) => {
          const etat = etats[e.id] ?? 'attente';
          return (
            <li key={e.id}>
              <div>
                <strong>{e.nom}</strong> <span className="muted small">· {e.sert}</span>
                {typeof etat === 'object' && (
                  <p className={etat.ok ? 'small' : 'error small'} role="status">
                    {etat.ok ? '✔ ' : '✘ '}
                    {etat.message}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn small"
                disabled={enCours || etat === 'cours'}
                onClick={() => void lancer(e)}
                aria-label={`Tester : ${e.nom}`}
              >
                {etat === 'cours' ? 'Essai…' : 'Tester'}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
