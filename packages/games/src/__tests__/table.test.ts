import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { AMBIANCE, AMBIANCES, ambianceDe } from '../common/ambiances.js';
import { forgetDrawn } from '../common/deck.js';
import * as jeux from '../table/jeux.js';
import { LIGNES_MAX, table, type TablePrivate, type TableState } from '../table/module.js';

beforeEach(forgetDrawn);

function bench(n = 3) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1000;
  let graine = 3;
  const ctx: GameContext = {
    now: () => now,
    schedule: (k, d) => void timers.set(k, now + d),
    cancel: (k) => void timers.delete(k),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const r0 = table.start(table.initialize({}, players, ctx), ctx);
  if (!r0.ok) throw new Error(r0.error);
  let s: TableState = r0.state;
  return {
    get s() {
      return s;
    },
    pub: () => table.getPublicState(s) as Record<string, any>,
    prive: (id: string) => table.getPlayerState(s, id) as TablePrivate,
    act(id: string, type: string, payload: unknown = {}) {
      const r = table.handleAction(
        s,
        players.find((p) => p.id === id)!,
        type,
        payload,
        ctx,
      );
      if (r.ok) s = r.state;
      return r.ok ? '' : r.error;
    },
    suivant: () => void (s = table.nextRound(s, ctx)),
    temps() {
      const [k, at] = [...timers][0]!;
      timers.delete(k);
      now = at;
      s = table.onTimer(s, k, ctx);
    },
    minuteurs: timers,
  };
}

describe('Papier, crayon et cie', () => {
  it('une manche : le sujet, le chrono quand on le lance, les points, le tableau', () => {
    const b = bench();
    expect(b.act('p1', 'choisir', { jeu: 'petit-bac' })).toBe('');
    expect(b.pub().titre).toMatch(/^[A-Z]$/);
    expect(new Set(b.pub().details).size).toBe(jeux.CATEGORIES_PAR_MANCHE);
    expect(b.minuteurs.size).toBe(0);
    b.act('p2', 'lancer');
    expect(b.act('p2', 'autre')).not.toBe('');
    b.temps();
    expect(b.s.phase).toBe('points');
    b.act('p0', 'gain', { id: 'p0', delta: 5 });
    b.act('p0', 'gain', { id: 'p0', delta: -1 });
    b.act('p2', 'gain', { id: 'p1', delta: 2 });
    b.act('p0', 'valider');
    expect(b.s).toMatchObject({ phase: 'tableau', points: { p0: 4, p1: 2, p2: 0 } });
    expect(b.act('p0', 'valider')).not.toBe('');
    b.act('p0', 'suite');
    expect(b.s).toMatchObject({ phase: 'manche', manche: 2, points: { p0: 4 } });
  });

  it('dessin et mime : le sujet n’est que sur le téléphone de l’acteur, et chacun passe', () => {
    const b = bench();
    b.act('p0', 'choisir', { jeu: 'mime' });
    const acteurs = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const acteur = b.s.acteur!;
      acteurs.add(acteur);
      const sujet = b.prive(acteur).secret!;
      expect(jeux.MIMES).toContain(sujet);
      expect(JSON.stringify(b.pub())).not.toContain(sujet);
      const autre = ['p0', 'p1', 'p2'].find((p) => p !== acteur)!;
      expect(b.prive(autre).secret).toBeNull();
      expect(b.act(autre, 'lancer')).toContain(b.s.players[acteur]!);
      // Un autre sujet, mais le même acteur.
      b.act(acteur, 'autre');
      expect(b.s.acteur).toBe(acteur);
      b.act(acteur, 'lancer');
      b.act(autre, 'stop');
      expect(b.pub().titre).toBe(b.s.carte!.titre);
      b.act(autre, 'valider');
      b.act(autre, 'suite');
    }
    expect(acteurs.size).toBe(3);
  });

  it('cadavre exquis : les six questions s’enchaînent toutes seules', () => {
    const b = bench();
    b.act('p0', 'choisir', { jeu: 'cadavre' });
    b.act('p0', 'lancer');
    for (let i = 0; i < 5; i++) b.temps();
    expect(b.s).toMatchObject({ phase: 'manche', etape: 5 });
    b.temps();
    expect(b.s.phase).toBe('points');
  });

  it('mon jeu de société : on compte tout de suite, avec un invité, et le plus petit total peut gagner', () => {
    const b = bench(2);
    b.act('p0', 'ajouter', { nom: 'Mamie' });
    expect(b.act('p0', 'ajouter', { nom: 'Mamie' })).not.toBe('');
    b.act('p0', 'choisir', { jeu: 'libre' });
    expect(b.s.phase).toBe('points');
    b.act('p0', 'gain', { id: 'p0', delta: 50 });
    b.act('p0', 'gain', { id: 'invite-1', delta: 10 });
    b.act('p0', 'gain', { id: 'p1', delta: 20 });
    b.act('p0', 'valider');
    expect(b.pub().ranking[0].name).toBe('Joueur 0');
    b.act('p0', 'sens', { petit: true });
    expect(b.pub().ranking.map((e: { name: string; points: number }) => [e.name, e.points])).toEqual([
      ['Mamie', 10],
      ['Joueur 1', 20],
      ['Joueur 0', 50],
    ]);
    expect(b.act('p1', 'retirer', { id: 'p0' })).not.toBe('');
    b.act('p1', 'terminer');
    // Seuls les vrais joueurs comptent pour les profils.
    expect(table.calculateScores(b.s).map((e) => e.playerId)).toEqual(['p1', 'p0']);
  });

  it('terminer compte les points déjà entrés, et le tableau a une limite', () => {
    const b = bench(2);
    for (let i = 0; i < LIGNES_MAX; i++) b.act('p0', 'ajouter', { nom: `i${i}` });
    expect(Object.keys(b.s.lignes)).toHaveLength(LIGNES_MAX);
    b.act('p0', 'choisir', { jeu: 'libre' });
    b.act('p0', 'gain', { id: 'p1', delta: 5 });
    b.act('p0', 'terminer');
    expect(b.s).toMatchObject({ phase: 'final', points: { p1: 5 } });
  });

  it('la télécommande fait avancer toute une manche', () => {
    const b = bench();
    b.act('p0', 'choisir', { jeu: 'liste' });
    const vues = [b.s.phase];
    for (let i = 0; i < 4; i++) {
      b.suivant();
      vues.push(b.s.phase);
    }
    expect(vues).toEqual(['manche', 'manche', 'points', 'tableau', 'manche']);
  });

  it('chaque jeu se lance, et aucune liste n’a de doublon', () => {
    for (const jeu of jeux.JEUX_TABLE) {
      const b = bench();
      expect(b.act('p0', 'choisir', { jeu }), jeu).toBe('');
    }
    for (const l of [
      jeux.CATEGORIES,
      jeux.DESSINS,
      jeux.MIMES,
      jeux.AVEUGLES,
      jeux.LISTES,
      jeux.ADRESSES,
      jeux.LETTRES,
    ])
      expect(new Set(l).size).toBe(l.length);
  });

  it('l’ambiance se choisit, et la TV la reconnaît', () => {
    const b = bench();
    expect(ambianceDe(b.pub())).toBe('calme');
    b.act('p1', 'ambiance', { ambiance: 'folie' });
    expect(ambianceDe(b.pub())).toBe('folie');
    expect(b.act('p1', 'ambiance', { ambiance: 'toString' })).not.toBe('');
    expect(ambianceDe({ ambiance: 'toString' })).toBeUndefined();
    expect(ambianceDe(null)).toBeUndefined();
    for (const a of AMBIANCES) expect(AMBIANCE[a].nom).toBeTruthy();
  });
});
