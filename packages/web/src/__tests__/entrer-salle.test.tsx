import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { codeFromScan, EntrerSalle, ListeSalles } from '../components/EntrerSalle.js';

describe('entrer dans une salle', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('propose toujours le code, même sans salle ouverte', () => {
    vi.stubGlobal('window', {});
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EntrerSalle codeInitial="12a34" />
      </MemoryRouter>,
    );
    expect(html).toContain('Code affiché sur l’écran');
    expect(html).toContain('value="1234"');
    expect(html).not.toContain('Salles ouvertes');
  });

  it('un bouton par salle ouverte', () => {
    const html = renderToStaticMarkup(
      <ListeSalles
        salles={[
          { code: '1234', jeu: 'Karaoké', joueurs: 1 },
          { code: '5678', jeu: 'Bruitages', joueurs: 3 },
        ]}
        onChoix={() => undefined}
      />,
    );
    expect(html).toContain('Rejoindre Karaoké (1 joueur, code 1234)');
    expect(html).toContain('Rejoindre Bruitages (3 joueurs, code 5678)');
  });

  it('lit le lien du QR code ou le code seul', () => {
    expect(codeFromScan('https://partyhub.test/j/4321?x=1')).toBe('4321');
    expect(codeFromScan(' 4321 ')).toBe('4321');
    expect(codeFromScan('https://ailleurs.test')).toBeNull();
  });
});
