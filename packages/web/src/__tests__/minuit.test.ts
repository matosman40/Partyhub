import { describe, expect, it } from 'vitest';
import { minuit } from '../components/Soiree.js';
import { championshipPill } from '../components/Championship.js';

describe('compte à rebours de minuit', () => {
  it('annonce le temps restant le soir, puis la dernière minute, puis la fête', () => {
    expect(minuit(new Date(2026, 11, 31, 21, 30), true)).toMatchObject({
      mode: 'pastille',
      texte: 'Minuit dans 2 h 30',
    });
    expect(minuit(new Date(2026, 11, 31, 23, 59, 50), false)).toMatchObject({ mode: 'decompte', texte: '10' });
    expect(minuit(new Date(2027, 0, 1, 0, 0, 5), false)).toMatchObject({ mode: 'fete', texte: 'Bonne année 2027 !' });
    expect(minuit(new Date(2027, 0, 1, 0, 1), true).mode).toBe('rien');
  });
  it('ne dérange pas un soir ordinaire, ni en journée', () => {
    expect(minuit(new Date(2026, 5, 12, 23, 59, 30), false).mode).toBe('rien');
    expect(minuit(new Date(2026, 11, 31, 10, 0), true).mode).toBe('rien');
    expect(minuit(new Date(2026, 5, 13, 0, 0, 3), true).texte).toBe('Il est minuit !');
  });
  it('la pastille du salon annonce le numéro du jeu', () => {
    const lobby = { championship: { length: 1, teams: 0 }, series: null, evening: { played: 2, next: [] } };
    expect(championshipPill(lobby)).toBe('Soirée : jeu 3');
  });
});
