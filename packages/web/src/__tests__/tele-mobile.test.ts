import { describe, expect, it } from 'vitest';
import { cadrage } from '../seat/TeleMobile.js';

describe('La TV dans le téléphone', () => {
  it('prend toute la largeur au-dessus de la manette', () => {
    expect(cadrage('haut', 384, 0)).toEqual({ echelle: 0.3, tourne: false });
  });
  it('se couche en plein écran quand le téléphone est tenu droit', () => {
    expect(cadrage('plein', 390, 844)).toEqual({ echelle: 390 / 720, tourne: true });
    expect(cadrage('plein', 844, 390)).toEqual({ echelle: 390 / 720, tourne: false });
  });
});
