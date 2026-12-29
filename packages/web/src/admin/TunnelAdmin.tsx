import { useEffect, useState } from 'react';
import type { TunnelView } from '@partyhub/shared';
import { api } from '../api.js';

const ETAT: Record<TunnelView['state'], string> = {
  off: 'Fermé',
  starting: 'Ouverture en cours',
  on: 'Ouvert',
  error: 'En panne',
};

/** Autorise les invités à distance. L’ouverture se fait ensuite depuis l’écran d’une salle. */
export function TunnelAdmin() {
  const [view, setView] = useState<TunnelView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<TunnelView>('/api/admin/tunnel')
      .then(setView)
      .catch((e: Error) => setError(e.message));
  }, []);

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
        Des amis peuvent jouer sans être chez vous. Une fois l’autorisation donnée, touchez « Inviter à distance » dans
        le salon de la TV : une adresse internet temporaire s’ouvre, par Cloudflare.
      </p>
      <ul className="muted small">
        <li>
          Sans adresse fixe, elle change à chaque ouverture. Toute personne qui la connaît peut rejoindre une salle avec
          son code.
        </li>
        <li>L’administration, le magasin et la création de salles restent réservés à votre réseau.</li>
        <li>Elle se ferme seule après 30 minutes sans salle, ou au bout de 8 heures.</li>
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
            <span>Autoriser les invités à distance</span>
          </label>
          <p className="small" role="status">
            État : {ETAT[view.state]}
            {view.url ? ` · ${view.url}` : ''}
          </p>
          <AdresseFixe key={view.fixed?.url ?? ''} view={view} onChange={setView} />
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

/** Adresse fixe et gratuite : un Worker, créé par l’administrateur dans son compte Cloudflare. */
function AdresseFixe({ view, onChange }: { view: TunnelView; onChange: (view: TunnelView) => void }) {
  const [url, setUrl] = useState(view.fixed?.url ?? '');
  const [source, setSource] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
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
  const show = () =>
    run(async () => {
      const { source } = await api<{ source: string }>('/api/admin/tunnel/worker');
      setSource(source);
      // Refusé hors HTTPS : le texte reste affiché, à copier à la main.
      await navigator.clipboard?.writeText(source).then(
        () => setCopie(true),
        () => setCopie(false),
      );
    });

  return (
    <details open={Boolean(view.fixed)}>
      <summary>Adresse fixe gratuite</summary>
      <div className="stack">
        <p className="muted small">
          Une adresse en HTTPS qui ne change jamais, avec un compte Cloudflare gratuit. À faire une seule fois.
        </p>
        <ol className="muted small">
          <li>
            Sur dash.cloudflare.com, créez un espace KV nommé <code>partyhub</code>.
          </li>
          <li>
            Créez un Worker « Hello World » nommé <code>partyhub</code>, puis déployez-le.
          </li>
          <li>
            Dans ses liaisons (Bindings), ajoutez l’espace KV sous le nom <code>ADRESSE</code>, en majuscules.
          </li>
          <li>Modifiez son code : effacez tout, collez le programme ci-dessous, puis déployez.</li>
          <li>Collez ici l’adresse du Worker, qui finit par workers.dev.</li>
        </ol>
        <button type="button" className="btn" disabled={busy} onClick={() => void show()}>
          Copier le programme du Worker
        </button>
        {source && (
          <>
            <p className="small" role="status">
              {copie ? 'Programme copié.' : 'Copiez tout ce texte.'} Il contient une clé : ne le partagez pas.
            </p>
            <textarea
              readOnly
              rows={6}
              value={source}
              aria-label="Programme du Worker"
              onFocus={(e) => e.target.select()}
            />
          </>
        )}
        <label>
          <span>Adresse du Worker</span>
          <input
            type="url"
            value={url}
            placeholder="https://partyhub.moncompte.workers.dev"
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
                : 'L’adresse fixe répond. Les invitations l’utiliseront.'}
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
