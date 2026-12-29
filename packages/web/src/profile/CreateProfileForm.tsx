import { useState, type FormEvent } from 'react';
import { PLAYER_NAME_MAX, type ProfileView } from '@partyhub/shared';
import { api } from '../api.js';
import { rememberDeviceProfile } from './session.js';

/**
 * Création d’un profil avec le seul pseudo. Pas de mot de passe : le profil reste sur cet appareil,
 * et le jeton de session le retrouve. Le nouveau profil devient le profil actif.
 */
export function CreateProfileForm({
  title = 'Comment vous appelez-vous ?',
  activate = true,
  onCreated,
}: {
  title?: string;
  /** Faux : le nouveau profil ne remplace pas le profil actif (profil d’un autre joueur de l’appareil). */
  activate?: boolean;
  onCreated: (profile: ProfileView, token: string) => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  /** Retrouver un profil créé sur un autre téléphone, au lieu d’en créer un. */
  const [retour, setRetour] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const displayName = name.trim();
    if (!displayName) {
      setError('Entrez votre nom.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ token: string; profile: ProfileView }>(
        retour ? '/api/profiles/retrouver' : '/api/profiles/register',
        { method: 'POST', body: JSON.stringify({ displayName, ...(code ? { code } : {}) }) },
      );
      rememberDeviceProfile({ token: res.token, id: res.profile.id, name: res.profile.displayName }, activate);
      onCreated(res.profile, res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const champCode = (
    <label className="field">
      <span>Code secret</span>
      <input
        value={code}
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        placeholder="4 à 6 chiffres"
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
      />
    </label>
  );

  return (
    <form className="card stack create-profile" onSubmit={submit}>
      <h2>{retour ? 'Content de vous revoir' : title}</h2>
      <p className="muted small">
        {retour
          ? 'Entrez le nom et le code secret de votre profil.'
          : 'Un nom suffit, sans mot de passe. Ce téléphone vous reconnaîtra : votre personnage, votre photo et vos sons vous suivent dans chaque salle.'}
      </p>
      <label className="field big-field">
        <span>Votre nom</span>
        <input
          value={name}
          maxLength={PLAYER_NAME_MAX}
          autoComplete="nickname"
          autoFocus
          aria-describedby="create-profile-name-count"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <p
        id="create-profile-name-count"
        className={`muted small${name.length >= PLAYER_NAME_MAX ? ' warn' : ''}`}
        aria-live="polite"
      >
        {name.length >= PLAYER_NAME_MAX
          ? `Limite atteinte : ${PLAYER_NAME_MAX} caractères au maximum (un émoji en compte deux).`
          : `${name.length} / ${PLAYER_NAME_MAX} caractères`}
      </p>
      {retour ? (
        champCode
      ) : (
        <details className="profil-code">
          <summary>Ajouter un code secret (facultatif)</summary>
          <p className="muted small">Il sert à retrouver ce profil sur un autre téléphone.</p>
          {champCode}
        </details>
      )}
      <button
        type="submit"
        className="btn primary big"
        disabled={busy || !name.trim() || (retour ? code.length < 4 : code.length > 0 && code.length < 4)}
      >
        {busy ? 'Un instant…' : retour ? 'Retrouver mon profil' : 'Continuer'}
      </button>
      <button
        type="button"
        className="link-btn"
        onClick={() => {
          setRetour(!retour);
          setError(null);
        }}
      >
        {retour ? 'Créer un nouveau profil' : 'Déjà venu ? Retrouver mon profil'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
