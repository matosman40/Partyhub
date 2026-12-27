import { useEffect, useState } from 'react';
import { checkTrust } from '../certificate/local.js';

/** Sur le téléphone : invite à installer le certificat, seulement s’il manque vraiment. */
export function CertificatNotice() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    void checkTrust(window.location).then((trusted) => {
      if (alive) setMissing(!trusted);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!missing) return null;
  return (
    <aside className="cert-notice" role="note">
      <p>
        <strong>Première fois ? Installez d’abord le certificat.</strong> Sans lui, la manette répond mal et le micro
        redemande l’autorisation. Une minute, une seule fois.
      </p>
      <a className="btn primary" href="/certificat">
        Installer le certificat
      </a>
    </aside>
  );
}
