import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { arcsDeRoue } from '../../../games/src/scenario/client/Roue.js';
import { brouillonSchema, manquesScenario, TYPES_ETAPE } from '@partyhub/shared';
import { EditeurEtape } from '../createur/EditeurEtape.js';
import { deplacer, enLignes, jeuVide, nomDeFichier, nouvelleEtape, resume } from '../createur/etapes.js';
import { MODELES } from '../createur/modeles.js';

describe('Créer mon jeu', () => {
  it('chaque modèle est jouable tel quel', () => {
    for (const m of MODELES) expect(manquesScenario(m.creer()), m.nom).toEqual([]);
    expect(new Set(MODELES.map((m) => m.id)).size).toBe(MODELES.length);
    // Chaque création repart d’étapes neuves.
    expect(MODELES[0]!.creer().etapes[0]!.id).not.toBe(MODELES[0]!.creer().etapes[0]!.id);
  });

  it('une étape neuve s’enregistre, se résume et s’affiche', () => {
    for (const type of TYPES_ETAPE) {
      const e = nouvelleEtape(type);
      expect(brouillonSchema.safeParse({ ...jeuVide(), etapes: [e] }).success, type).toBe(true);
      expect(resume(e).length, type).toBeGreaterThan(0);
      const html = renderToStaticMarkup(<EditeurEtape etape={e} mode="hybride" changer={() => undefined} />);
      expect(html, type).toContain('Plus de réglages');
    }
  });

  it('déplace une étape, et ignore un déplacement impossible', () => {
    expect(deplacer(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(deplacer(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'c', 'b']);
    expect(deplacer(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });

  it('une liste collée devient des lignes propres', () => {
    expect(enLignes(' un \n\n deux\r\n', 60)).toEqual(['un', 'deux']);
    expect(enLignes('a\nb\nc', 2)).toEqual(['a', 'b']);
  });

  it('nomme le fichier sans accent ni espace', () => {
    expect(nomDeFichier('Soirée d’Été !')).toBe('soiree-d-ete.partyhub.json');
    expect(nomDeFichier('🎲')).toBe('mon-jeu.partyhub.json');
  });

  it('la roue fait un tour complet, et chaque case a sa part', () => {
    const arcs = arcsDeRoue([1, 2, 1]);
    expect(arcs).toEqual([
      { de: 0, a: 90 },
      { de: 90, a: 270 },
      { de: 270, a: 360 },
    ]);
  });
});
