import { useSearchParams } from 'react-router-dom';
import { Breadcrumb } from '../components/Breadcrumb.js';
import { CertificatNotice } from '../components/CertificatNotice.js';
import { EntrerSalle } from '../components/EntrerSalle.js';
import { useMusicSlot } from '../sounds.js';

export function JoinPage() {
  useMusicSlot('menus');
  const [params] = useSearchParams();

  return (
    <main className="page player center fade-in">
      <h1>Rejoindre une salle</h1>
      <EntrerSalle codeInitial={params.get('code') ?? ''} focus />
      <CertificatNotice />
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Rejoindre une salle' }]} />
    </main>
  );
}
