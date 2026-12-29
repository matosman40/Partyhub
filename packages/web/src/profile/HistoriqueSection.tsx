import { useCallback, useEffect, useState } from 'react';
import type { PartieJouee, ProfileView } from '@partyhub/shared';
import { api } from '../api.js';
import { authHeaders } from './session.js';

const PREMIERES = 8;
const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const heure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « 1er », « 2e »… */
export const rangEcrit = (n: number): string => (n === 1 ? '1er' : `${n}e`);

/** Les parties du joueur : avec qui, son rang, et les photos ou sons gardés avec l’accord de leur auteur. */
export function HistoriqueSection({ album, onAlbum }: { album: boolean; onAlbum: () => void }) {
  const [parties, setParties] = useState<PartieJouee[] | null>(null);
  const [tout, setTout] = useState(false);
  const [sur, setSur] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const charger = useCallback(() => {
    api<{ parties: PartieJouee[] }>('/api/profiles/me/historique', { headers: authHeaders() })
      .then((r) => setParties(r.parties))
      .catch((e: Error) => {
        setParties([]);
        setError(e.message);
      });
  }, []);
  useEffect(charger, [charger]);

  const faire = (path: string, init: RequestInit, apres: () => void) => {
    setError(null);
    api(path, { ...init, headers: authHeaders() })
      .then(apres)
      .catch((e: Error) => setError(e.message));
  };
  const miens = parties?.some((p) => p.souvenirs.some((s) => s.moi)) ?? false;

  return (
    <section id="historique" className="card stack" aria-labelledby="historique-title">
      <h2 id="historique-title">Mes parties</h2>
      {parties === null ? (
        <p className="muted">Chargement…</p>
      ) : parties.length === 0 ? (
        <p className="muted small">Vos prochaines parties s’afficheront ici, avec les joueurs et votre rang.</p>
      ) : (
        <ol className="historique">
          {parties.slice(0, tout ? undefined : PREMIERES).map((p) => {
            const moi = p.joueurs.find((j) => j.moi);
            const autres = p.joueurs.filter((j) => !j.moi);
            return (
              <li key={p.id}>
                <p className="historique-tete">
                  <strong>{p.jeu}</strong>
                  <span className="muted small">
                    {jour.format(p.fin)}, {heure.format(p.fin)}
                  </span>
                </p>
                <p className="small">
                  {moi && `${rangEcrit(moi.rank)} sur ${p.joueurs.length}, ${moi.points} points`}
                  {autres.length > 0 && ` · avec ${autres.map((j) => j.name).join(', ')}`}
                </p>
                {p.souvenirs.length > 0 && (
                  <ul className="souvenirs">
                    {p.souvenirs.map((s) => (
                      <li key={s.id}>
                        {s.genre === 'image' ? (
                          <a href={`/api/album/${s.id}`} target="_blank" rel="noreferrer">
                            <img src={`/api/album/${s.id}`} alt={`Photo de ${s.auteur}`} loading="lazy" />
                          </a>
                        ) : (
                          <audio controls preload="none" src={`/api/album/${s.id}`} aria-label={`Son de ${s.auteur}`} />
                        )}
                        <span className="small">{s.moi ? 'Vous' : s.auteur}</span>
                        {s.moi && (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => faire(`/api/profiles/me/souvenirs/${s.id}`, { method: 'DELETE' }, charger)}
                          >
                            Effacer
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {!tout && (parties?.length ?? 0) > PREMIERES && (
        <button type="button" className="btn small" onClick={() => setTout(true)}>
          Voir les {parties!.length} parties
        </button>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={album}
          onChange={(e) =>
            faire('/api/profiles/me', { method: 'PUT', body: JSON.stringify({ album: e.target.checked }) }, onAlbum)
          }
        />
        <span>Garder mes photos et mes sons dans l’album, quand il est ouvert</span>
      </label>
      <p className="muted small">
        Les joueurs de la même partie peuvent les voir. Ils s’effacent au bout de 30 jours, ou quand vous voulez.
      </p>
      {miens && (
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            if (!sur) return setSur(true);
            setSur(false);
            faire('/api/profiles/me/souvenirs', { method: 'DELETE' }, charger);
          }}
        >
          {sur ? 'Tout effacer, vraiment ?' : 'Effacer tous mes souvenirs'}
        </button>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Dans le salon : l’accord du joueur, demandé une fois. Sans réponse, rien n’est gardé. */
export function AccordAlbum({ token }: { token: string }) {
  const [accord, setAccord] = useState<boolean | null>(null);
  const headers = { Authorization: `Bearer ${token}` };
  useEffect(() => {
    let vivant = true;
    api<{ profile: ProfileView }>('/api/profiles/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => vivant && setAccord(r.profile.album))
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, [token]);
  if (accord === null) return null;
  return (
    <label className="check accord-album">
      <input
        type="checkbox"
        checked={accord}
        onChange={(e) => {
          const voulu = e.target.checked;
          setAccord(voulu);
          api<{ profile: ProfileView }>('/api/profiles/me', {
            method: 'PUT',
            headers,
            body: JSON.stringify({ album: voulu }),
          })
            .then((r) => setAccord(r.profile.album))
            .catch(() => setAccord(!voulu));
        }}
      />
      <span>
        <strong>Album de la soirée</strong> Garder mes photos et mes sons 30 jours. Les joueurs de la partie pourront
        les revoir.
      </span>
    </label>
  );
}
