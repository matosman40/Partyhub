import { useEffect, useState } from 'react';
import { certificatVu, checkTrust, lienCertificat, noterCertificatVu } from '../certificate/local.js';

/**
 * Sur le téléphone : simple rappel, jamais un barrage. Il ne s’affiche que si deux essais échouent, se ferme pour de
 * bon, et le jeu reste utilisable juste à côté.
 */
export function CertificatNotice() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (certificatVu()) return;
    let alive = true;
    void (async () => {
      if (await checkTrust(window.location)) return;
      if (await checkTrust(window.location)) return;
      if (alive) setMissing(true);
    })();
    return () => {
      alive = false;
    };
  }, []);
  if (!missing) return null;
  return (
    <aside className="cert-notice" role="note">
      <p>
        <strong>Vous pouvez jouer tout de suite.</strong> Seuls le micro et la caméra ont besoin du certificat.
      </p>
      <div className="prep-actions">
        <button
          type="button"
          className="btn small"
          onClick={() => {
            noterCertificatVu();
            setMissing(false);
          }}
        >
          Ne plus afficher
        </button>
        <a className="link-btn" href={lienCertificat(window.location.pathname)}>
          Installer le certificat
        </a>
      </div>
    </aside>
  );
}
