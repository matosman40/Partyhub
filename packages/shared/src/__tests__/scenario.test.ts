import { describe, expect, it } from 'vitest';
import { brouillonSchema, lireNombre, manquesScenario, scenarioSchema } from '../scenario.js';

const jeu = (etapes: object[], plus: object = {}) => ({ v: 1, nom: 'Mon jeu', etapes, ...plus });

describe('Format des jeux créés', () => {
  it('garde un brouillon inachevé, mais ne le dit pas jouable', () => {
    const vide = jeu([{ id: 'a', type: 'vote', consigne: '' }], { nom: '' });
    expect(brouillonSchema.safeParse(vide).success).toBe(true);
    expect(manquesScenario(vide).map((m) => m.etape)).toEqual(expect.arrayContaining([null, 0]));
    expect(manquesScenario(jeu([{ id: 'a', type: 'joueur' }]))).toEqual([]);
  });

  it('refuse tout champ inconnu : un fichier importé ne peut rien glisser d’autre', () => {
    expect(brouillonSchema.safeParse(jeu([{ id: 'a', type: 'joueur', script: 'alert(1)' }])).success).toBe(false);
    expect(brouillonSchema.safeParse(jeu([{ id: 'a', type: 'code' }])).success).toBe(false);
    expect(brouillonSchema.safeParse({ ...jeu([]), v: 2 }).success).toBe(false);
  });

  it('signale ce qui empêcherait de jouer', () => {
    const dit = (etape: object, avant: object[] = []) =>
      manquesScenario(jeu([...avant, { id: 'z', ...etape }])).map((m) => m.message);
    expect(dit({ type: 'vote', consigne: 'x', cible: 'reponses' })[0]).toContain('Écrire');
    expect(
      dit({ type: 'vote', consigne: 'x', cible: 'reponses' }, [{ id: 'a', type: 'texte', consignes: ['y'] }]),
    ).toEqual([]);
    expect(dit({ type: 'roue', titre: 'r', cases: [{ texte: 'a' }] })[0]).toContain('deux cases');
    expect(dit({ type: 'question', questions: [{ texte: 'q', choix: ['a'] }] })[0]).toContain('deux choix');
    expect(dit({ type: 'question', forme: 'nombre', questions: [{ texte: 'q', reponse: 'douze' }] })[0]).toContain(
      'nombre',
    );
    expect(manquesScenario(jeu([{ id: 'a', type: 'joueur', actif: false }]))[0]!.message).toContain('au moins une');
  });

  it('remplit les réglages absents', () => {
    expect(scenarioSchema.parse(jeu([{ id: 'a', type: 'gage', gages: ['x'] }]))).toMatchObject({
      mode: 'hybride',
      tours: 3,
      etapes: [{ actif: true, si: 'toujours', suite: 'auto', qui: 'designe', validation: 'groupe' }],
    });
  });

  it('lit un nombre écrit à la française', () => {
    expect([lireNombre('1 200,5'), lireNombre('-3'), lireNombre('douze'), lireNombre('')]).toEqual([
      1200.5,
      -3,
      null,
      null,
    ]);
  });
});
