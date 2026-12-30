import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ChoixGif } from '../components/MediasSoiree.js';

it('la fenêtre de GIF propose une recherche, les humeurs et un bouton pour fermer', () => {
  const html = renderToStaticMarkup(
    <ChoixGif onSearch={() => Promise.resolve([])} onPick={() => undefined} onClose={() => undefined} />,
  );
  expect(html).toContain('role="dialog"');
  expect(html).toContain('type="search"');
  expect(html).toContain('aria-label="Fermer"');
  expect(html).toContain('Mort de rire');
});
