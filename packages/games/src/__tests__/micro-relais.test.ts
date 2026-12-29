import { describe, expect, it } from 'vitest';
import { gainAuto } from '../client/micro-direct.js';
import { compacter, deplier, prochainDepart } from '../client/micro-relais.js';

describe('Voix par le serveur', () => {
  it('réduit le débit sans abîmer le son, et borne les pointes', () => {
    const son = deplier(compacter(new Float32Array([0.5, 0.5, 0.5, -0.25, -0.25, -0.25, 3, 3, 3, 1]), 3));
    expect(son).toHaveLength(3);
    expect(son[0]).toBeCloseTo(0.5, 3);
    expect(son[1]).toBeCloseTo(-0.25, 3);
    expect(son[2]).toBeCloseTo(1, 3);
  });
  it('enchaîne les paquets, reprend après un trou et jette le retard', () => {
    // Premier paquet, ou trou : une petite réserve.
    expect(prochainDepart(0, 10)).toBeCloseTo(10.08);
    // À l’heure : bout à bout.
    expect(prochainDepart(10.1, 10.05)).toBe(10.1);
    // Trop d’avance sur la lecture : la voix prendrait du retard sur la musique.
    expect(prochainDepart(10.5, 10.05)).toBeNull();
  });
});

describe('Niveau automatique de la voix', () => {
  const apres = (rms: number, tours: number, depart = 2) => {
    let g = depart;
    for (let i = 0; i < tours; i++) g = gainAuto(g, rms);
    return g;
  };
  it('monte un micro faible, baisse un micro fort, et ne touche à rien dans le silence', () => {
    expect(apres(0.03, 60) * 0.03).toBeCloseTo(0.16, 2);
    expect(apres(0.4, 60)).toBeCloseTo(0.7, 2);
    expect(apres(0.0005, 60)).toBe(2);
    // Jamais au-delà : ce serait la salle qu’on amplifie.
    expect(apres(0.005, 200)).toBeLessThanOrEqual(8);
  });
});
