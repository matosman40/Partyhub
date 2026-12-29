import { describe, expect, it } from 'vitest';
import { modeInstallation } from '../components/InstallerAppli.js';

const base = {
  ua: 'Mozilla/5.0 (Linux; Android 14)',
  tactile: 5,
  installee: false,
  hote: 'fete.pages.dev',
  invite: false,
};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

describe('Bouton « écran d’accueil »', () => {
  it('explique sur iPhone et iPad, installe directement quand le navigateur le propose', () => {
    expect(modeInstallation({ ...base, ua: IPHONE })).toBe('iphone');
    expect(modeInstallation({ ...base, ua: MAC })).toBe('iphone');
    expect(modeInstallation({ ...base, ua: MAC, tactile: 0 })).toBe('rien');
    expect(modeInstallation({ ...base, invite: true })).toBe('direct');
    expect(modeInstallation(base)).toBe('rien');
  });
  it('se tait dans l’appli installée, et sur une adresse qui ne durera pas', () => {
    expect(modeInstallation({ ...base, ua: IPHONE, installee: true })).toBe('rien');
    expect(modeInstallation({ ...base, ua: IPHONE, hote: 'petit-ours.trycloudflare.com' })).toBe('rien');
  });
});
