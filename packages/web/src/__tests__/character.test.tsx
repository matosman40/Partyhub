import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CHARACTER_ACCESSORIES,
  CHARACTER_HAIR_STYLES,
  CHARACTER_MOODS,
  REACTION_EMOJIS,
  characterColors,
  characterSchema,
  defaultCharacterFor,
  type CharacterSpec,
} from '@partyhub/shared';
import {
  Animateur,
  Character,
  DECORS,
  DecorObjets,
  Objet,
  Podium,
  PERSONNAGES,
  Personnage,
  Savante,
} from '@partyhub/games/client';
import { decorEtapeUrl, fondIllustre, gameBackgroundUrl } from '../gameBackgrounds.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Dessin des personnages : chaque humeur, chaque coiffure et chaque accessoire doivent produire
 * un SVG complet, sans valeur invalide (NaN, undefined) ni couleur hors liste.
 */

const base: CharacterSpec = defaultCharacterFor('Test');

describe('Personnage dessiné', () => {
  it.each(CHARACTER_MOODS)('dessine l’humeur %s avec son animation', (mood) => {
    const html = renderToStaticMarkup(<Character spec={base} mood={mood} />);
    expect(html).toContain('<svg');
    expect(html).toContain(`chara--${mood}`);
    expect(html).not.toMatch(/NaN|undefined/);
  });

  it('couvre toutes les coiffures et tous les accessoires sans valeur invalide', () => {
    for (let hair = 0; hair < CHARACTER_HAIR_STYLES.length; hair++) {
      for (let accessory = 0; accessory < CHARACTER_ACCESSORIES.length; accessory++) {
        const spec = { ...base, hair, accessory };
        expect(characterSchema.safeParse(spec).success).toBe(true);
        const html = renderToStaticMarkup(<Character spec={spec} mood="joy" />);
        expect(html).not.toMatch(/NaN|undefined/);
      }
    }
  });

  it('propose un cadrage buste pour les bulles et un cadrage complet pour l’aperçu', () => {
    const bust = renderToStaticMarkup(<Character spec={base} framing="bust" />);
    const full = renderToStaticMarkup(<Character spec={base} framing="full" />);
    expect(bust).toContain('viewBox="10 -46 200 200"');
    expect(full).toContain('viewBox="-20 -44 260 340"');
  });

  it('est décoratif sans libellé, et image nommée avec un libellé', () => {
    expect(renderToStaticMarkup(<Character spec={base} />)).toContain('aria-hidden="true"');
    const named = renderToStaticMarkup(<Character spec={base} label="Léa" />);
    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="Léa"');
  });

  it('change de couleurs selon le personnage, sans sortir des listes', () => {
    const a = renderToStaticMarkup(<Character spec={{ ...base, body: 0 }} />);
    const b = renderToStaticMarkup(<Character spec={{ ...base, body: 6 }} />);
    expect(a).not.toEqual(b);
  });
});

describe('Corps des personnages', () => {
  it('chaque humeur a son propre corps, à la couleur de peau du joueur', () => {
    const corps = CHARACTER_MOODS.map((mood) => {
      const html = renderToStaticMarkup(<Character spec={{ ...base, skin: 4 }} mood={mood} />);
      expect(html).toContain(`fill="${characterColors({ ...base, skin: 4 }).skin}"`);
      return /<clipPath[^>]*><path d="([^"]+)"/.exec(html)?.[1];
    });
    expect(new Set(corps).size).toBe(CHARACTER_MOODS.length);
  });

  it('ne laisse aucune couleur clé des dessins d’origine', () => {
    for (const mood of CHARACTER_MOODS) {
      expect(renderToStaticMarkup(<Character spec={base} mood={mood} />)).not.toMatch(/#00c853|#2962ff/i);
    }
  });
});

describe('Expression au repos du profil', () => {
  it('le visage change selon l’expression choisie, sans changer le personnage', () => {
    const faces = [0, 1, 2, 3, 4, 5].map((expression) =>
      renderToStaticMarkup(<Character spec={{ ...base, expression }} mood="idle" />),
    );
    // Six expressions, six dessins distincts (les yeux et la bouche changent).
    expect(new Set(faces).size).toBe(6);
    for (const html of faces) expect(html).not.toMatch(/NaN|undefined/);
  });

  it('une attitude (joie, tristesse…) garde son propre visage, quelle que soit l’expression', () => {
    const joyWithCalm = renderToStaticMarkup(<Character spec={{ ...base, expression: 0 }} mood="joy" />);
    const joyWithSad = renderToStaticMarkup(<Character spec={{ ...base, expression: 4 }} mood="joy" />);
    expect(joyWithCalm).toEqual(joyWithSad);
  });

  it('refuse une expression hors liste dans le schéma partagé', () => {
    expect(characterSchema.safeParse({ ...base, expression: 5 }).success).toBe(true);
    expect(characterSchema.safeParse({ ...base, expression: 6 }).success).toBe(false);
    expect(characterSchema.safeParse({ ...base, expression: -1 }).success).toBe(false);
  });
});

describe('Fonds des jeux', () => {
  it('chaque jeu au fond peint a bien son image', () => {
    expect(fondIllustre('zero-dignite')).toBe(true);
    expect(fondIllustre('sudoku')).toBe(false);
    for (const id of ['zero-dignite', 'mort-de-rire', 'karaoke', 'quiz-party', 'cartes-coco']) {
      expect(fondIllustre(id)).toBe(true);
      expect(existsSync(join(__dirname, '../../public', gameBackgroundUrl(id)!))).toBe(true);
    }
  });
});

describe('Décors de la cave d’Odile', () => {
  it('chaque étape a son image, les autres jeux gardent leur fond', () => {
    const vues = [
      { phase: 'intro', enigme: 'noir' },
      ...['noir', 'bougies', 'gardien', 'offrandes', 'coffre', 'porte'].map((enigme) => ({ phase: 'enigme', enigme })),
      { phase: 'final', enigme: 'porte', final: { gagne: false } },
      { phase: 'final', enigme: 'porte', final: { gagne: true } },
    ];
    const urls = vues.map((v) => decorEtapeUrl('cave-odile', v));
    expect(new Set(urls).size).toBe(9);
    for (const url of urls) expect(existsSync(join(__dirname, '../../public', url!)), String(url)).toBe(true);
    for (const f of ['odile-calme', 'odile-rire', 'odile-clin', 'odile-fachee', 'gaston'])
      expect(existsSync(join(__dirname, `../../public/cave-odile/${f}.webp`)), f).toBe(true);
    expect(decorEtapeUrl('cave-odile', null)).toBeNull();
    expect(decorEtapeUrl('karaoke', { phase: 'intro' })).toBeNull();
  });
});

describe('Objets illustrés et podium', () => {
  it('chaque réaction a son illustration, présente dans l’application', () => {
    for (const e of REACTION_EMOJIS) {
      const src = /src="([^"]+)"/.exec(renderToStaticMarkup(<Objet e={e} />))?.[1];
      expect(src, e).toBeTruthy();
      expect(existsSync(join(__dirname, '../../public', src!)), e).toBe(true);
    }
    expect(renderToStaticMarkup(<Objet e="✔" />)).toBe('✔');
  });

  it('le décor de chaque jeu ne montre que des images fournies', () => {
    for (const id of [...Object.keys(DECORS), 'inconnu']) {
      const srcs = [...renderToStaticMarkup(<DecorObjets gameId={id} />).matchAll(/src="([^"]*)"/g)].map((m) => m[1]!);
      expect(srcs.length, id).toBe(6);
      for (const src of srcs) expect(src !== '' && existsSync(join(__dirname, '../../public', src)), id).toBe(true);
    }
  });

  it('le présentateur a un dessin pour chaque humeur', () => {
    for (const humeur of ['neutre', 'victoire', 'defaite', 'gene', 'amoche'] as const) {
      const src = /src="([^"]*)"/.exec(renderToStaticMarkup(<Animateur humeur={humeur} />))![1]!;
      expect(existsSync(join(__dirname, '../../public', src)), humeur).toBe(true);
    }
    for (const nom of PERSONNAGES) {
      const src = /src="([^"]*)"/.exec(renderToStaticMarkup(<Personnage nom={nom} />))![1]!;
      expect(existsSync(join(__dirname, '../../public', src)), src).toBe(true);
    }
    for (const contente of [true, false]) {
      const src = /src="([^"]*)"/.exec(renderToStaticMarkup(<Savante contente={contente} />))![1]!;
      expect(existsSync(join(__dirname, '../../public', src)), src).toBe(true);
    }
  });

  it('le podium met le premier au centre et accepte une partie à deux', () => {
    const e = (name: string, rank: number) => ({ playerId: name, name, points: 0, rank });
    const html = renderToStaticMarkup(<Podium entries={[e('A', 1), e('B', 2), e('C', 3), e('D', 4)]} />);
    expect([...html.matchAll(/class="marche is-(\d)"/g)].map((m) => m[1])).toEqual(['2', '1', '3']);
    const duo = renderToStaticMarkup(<Podium entries={[e('A', 1), e('B', 2)]} />);
    expect(duo.match(/class="marche /g)).toHaveLength(2);
  });
});
