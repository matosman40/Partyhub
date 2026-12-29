import { describe, expect, it } from 'vitest';
import { empreinte, peutProposer } from '../components/NouvelleVersion.js';

describe('Page restée ouverte pendant une mise à jour', () => {
  it('reconnaît la version au nom du fichier principal', () => {
    expect(empreinte('<script type="module" src="/assets/index-kp13M-ag.js"></script>')).toBe(
      '/assets/index-kp13M-ag.js',
    );
    expect(empreinte('<html></html>')).toBeNull();
  });
  it('ne dérange pas une partie', () => {
    expect(peutProposer('/admin')).toBe(true);
    expect(peutProposer('/join')).toBe(true);
    for (const p of ['/tv/1234', '/j/1234', '/spectate/1234']) expect(peutProposer(p)).toBe(false);
  });
});
