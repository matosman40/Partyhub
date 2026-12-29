import { useEffect, useState } from 'react';
import type { TunnelView } from '@partyhub/shared';
import { api } from '../api.js';

const ETAT: Record<TunnelView['state'], string> = {
  off: 'Fermé',
  starting: 'Ouverture en cours',
  on: 'Ouvert',
  error: 'En panne',
};

/** Autorise l’accès par Cloudflare. L’adresse s’ouvre ensuite toute seule, dès qu’une salle est créée. */
interface ReglageHote {
  motDePasse: boolean;
  permanent: boolean;
}

export function TunnelAdmin() {
  const [view, setView] = useState<TunnelView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hote, setHote] = useState<ReglageHote | null>(null);

  useEffect(() => {
    api<TunnelView>('/api/admin/tunnel')
      .then(setView)
      .catch((e: Error) => setError(e.message));
    api<ReglageHote>('/api/admin/tunnel/hote')
      .then(setHote)
      .catch(() => undefined);
  }, []);
  // L’ouverture et la vérification durent plusieurs minutes : l’état affiché doit suivre sans recharger la page.
  useEffect(() => {
    const suivi = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      api<TunnelView>('/api/admin/tunnel')
        .then(setView)
        .catch(() => undefined);
    }, 5000);
    return () => clearInterval(suivi);
  }, []);
  async function garderOuverte(permanent: boolean) {
    setError(null);
    try {
      setHote(await api<ReglageHote>('/api/admin/tunnel/hote', { method: 'PUT', body: JSON.stringify({ permanent }) }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function save(allowed: boolean) {
    setError(null);
    try {
      setView(await api<TunnelView>('/api/admin/tunnel', { method: 'PUT', body: JSON.stringify({ allowed }) }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="stack">
      <p className="muted small">
        Une fois l’autorisation donnée, chaque salle s’ouvre avec une adresse internet, par Cloudflare. Les téléphones y
        ont le micro et la caméra sans installer de certificat, chez vous comme ailleurs.
      </p>
      <ul className="muted small">
        <li>
          Sans adresse fixe, elle change à chaque ouverture. Toute personne qui la connaît peut rejoindre une salle avec
          son code.
        </li>
        <li>
          L’administration et le magasin restent réservés à votre réseau. La création de parties aussi, sauf avec le mot
          de passe d’hôte ci-dessous.
        </li>
        <li>
          Elle se ferme seule après 30 minutes sans salle, ou au bout de 8 heures, sauf si vous la gardez ouverte.
        </li>
      </ul>
      {view && !view.available && (
        <p className="notice">Cette installation ne contient pas l’outil de Cloudflare. Mettez l’image à jour.</p>
      )}
      {view && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={view.allowed}
              disabled={!view.available && !view.allowed}
              onChange={(e) => void save(e.target.checked)}
            />
            <span>Passer par Cloudflare pour toutes les salles</span>
          </label>
          {view.allowed && hote && (
            <label className="check">
              <input type="checkbox" checked={hote.permanent} onChange={(e) => void garderOuverte(e.target.checked)} />
              <span>Garder l’adresse ouverte en permanence : le QR code est prêt sans attendre (conseillé)</span>
            </label>
          )}
          <p className="small" role="status">
            État : {ETAT[view.state]}
            {view.url ? ` · ${view.url}` : ''}
          </p>
          <AdresseFixe key={view.fixed?.url ?? ''} view={view} onChange={setView} />
          {hote && <CreerDeLoin autorise={view.allowed} etat={hote} setEtat={setHote} />}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Adresse fixe et gratuite : un projet Pages, créé par l’administrateur dans son compte Cloudflare. */
function AdresseFixe({ view, onChange }: { view: TunnelView; onChange: (view: TunnelView) => void }) {
  const [url, setUrl] = useState(view.fixed?.url ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const save = (value: string) =>
    run(async () =>
      onChange(
        await api<TunnelView>('/api/admin/tunnel/fixe', { method: 'PUT', body: JSON.stringify({ url: value }) }),
      ),
    );

  return (
    <details open={Boolean(view.fixed)}>
      <summary>Adresse fixe gratuite</summary>
      <div className="stack">
        <p className="muted small">
          Une adresse en HTTPS qui ne change jamais, avec un compte Cloudflare gratuit. À faire une seule fois.
        </p>
        <a className="btn" href="/api/admin/tunnel/adresse-fixe.zip" download>
          Télécharger le programme (zip)
        </a>
        <p className="muted small">Il contient une clé : ne le partagez pas.</p>
        <ol className="muted small">
          <li>
            Sur dash.cloudflare.com, créez un espace KV nommé <code>partyhub</code>.
          </li>
          <li>
            Créez un{' '}
            <a
              href="https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages"
              target="_blank"
              rel="noreferrer"
            >
              projet Pages
            </a>{' '}
            → « Drag and drop your files » : choisissez un nom, il sera dans l’adresse, puis déposez le zip. L’adresse
            obtenue doit finir par pages.dev. En workers.dev, ce n’est pas le bon type de projet : il refuse l’étape
            suivante.
          </li>
          <li>
            Dans ce projet, Settings → Bindings : ajoutez l’espace KV sous le nom <code>ADRESSE</code>, en majuscules.
          </li>
          <li>Déposez le même zip une seconde fois (Create a new deployment, Production).</li>
          <li>Collez ici l’adresse du projet, qui finit par pages.dev.</li>
        </ol>
        <label>
          <span>Adresse du projet</span>
          <input
            type="url"
            value={url}
            placeholder="https://ma-soiree.pages.dev"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <button type="button" className="btn primary" disabled={busy || !url.trim()} onClick={() => void save(url)}>
          {busy ? 'Vérification…' : 'Enregistrer et vérifier'}
        </button>
        {view.fixed && (
          <>
            <p className={view.fixed.error ? 'error' : 'small'} role="status">
              {view.fixed.error
                ? `${view.fixed.error} En attendant, l’adresse temporaire est utilisée.`
                : view.fixed.ready
                  ? '✔ L’adresse fixe mène à ce serveur. Les invitations l’utilisent.'
                  : view.state === 'on'
                    ? 'Cloudflare a reçu l’adresse. Vérification en cours : deux minutes environ, l’adresse temporaire sert en attendant.'
                    : 'Enregistrée. Elle sera vérifiée à la prochaine ouverture.'}
            </p>
            <button type="button" className="link-btn" disabled={busy} onClick={() => void save('')}>
              Oublier l’adresse fixe
            </button>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}

/** Créer une partie quand on n’est pas chez soi : un mot de passe à part, et l’adresse laissée ouverte. */
function CreerDeLoin({
  autorise,
  etat,
  setEtat,
}: {
  autorise: boolean;
  etat: ReglageHote;
  setEtat: (etat: ReglageHote) => void;
}) {
  const [motDePasse, setMotDePasse] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  async function regler(corps: { motDePasse?: string; permanent?: boolean }, texte: string) {
    setMessage(null);
    try {
      setEtat(await api('/api/admin/tunnel/hote', { method: 'PUT', body: JSON.stringify(corps) }));
      setMotDePasse('');
      setMessage({ ok: true, texte });
    } catch (e) {
      setMessage({ ok: false, texte: (e as Error).message });
    }
  }
  return (
    <details open={etat.motDePasse}>
      <summary>Créer une partie quand je ne suis pas chez moi</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void regler({ motDePasse, permanent: true }, 'Mot de passe enregistré, adresse laissée ouverte.');
        }}
      >
        <p className="muted small">
          Choisissez un mot de passe d’hôte, différent de celui de l’administration. Sur votre adresse Cloudflare, il
          sera demandé à la création d’une partie, une fois par appareil. L’administration, elle, reste fermée depuis
          internet.
        </p>
        <label className="field">
          <span>{etat.motDePasse ? 'Nouveau mot de passe d’hôte' : 'Mot de passe d’hôte'} (8 caractères au moins)</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
        </label>
        <button type="submit" className="btn primary" disabled={!autorise || motDePasse.length < 8}>
          Enregistrer
        </button>
        {!autorise && <p className="notice">Cochez d’abord « Passer par Cloudflare pour toutes les salles ».</p>}
        {etat.motDePasse && (
          <button
            type="button"
            className="link-btn"
            onClick={() => void regler({ motDePasse: '' }, 'Création à distance interdite.')}
          >
            Interdire la création à distance
          </button>
        )}
        {message && (
          <p className={message.ok ? 'small' : 'error'} role="status">
            {message.texte}
          </p>
        )}
      </form>
    </details>
  );
}
