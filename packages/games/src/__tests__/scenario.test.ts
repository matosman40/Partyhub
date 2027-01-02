import { describe, expect, it } from 'vitest';
import { scenarioSchema, type GameContext, type PlayerRef } from '@partyhub/shared';
import { createScenarioGame, VERDICT_MAX_MS, type ScenarioState } from '../scenario/module.js';

/** Partie simulée : horloge, minuteurs et hasard maîtrisés. */
function bench(etapes: object[], reglages: object = {}, n = 3) {
  const jeu = scenarioSchema.parse({
    v: 1,
    nom: 'Essai',
    tours: 1,
    ...reglages,
    etapes: etapes.map((e, i) => ({ id: `e${i}`, ...e })),
  });
  const module = createScenarioGame(jeu, { id: 'perso-x', auteur: 'Léa' });
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const connectes = new Set(players.map((p) => p.id));
  const timers = new Map<string, number>();
  let now = 1_000;
  let graine = 7;
  const ctx: GameContext = {
    now: () => now,
    schedule: (k, d) => void timers.set(k, now + d),
    cancel: (k) => void timers.delete(k),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => [...connectes],
  };
  const r0 = module.start(module.initialize(module.defaultSettings, players, ctx), ctx);
  if (!r0.ok) throw new Error(r0.error);
  let s: ScenarioState = r0.state;
  const appliquer = (r: { ok: boolean; state?: ScenarioState; error?: string }) => {
    if (r.ok) s = r.state!;
    return r.ok ? '' : r.error!;
  };
  const b = {
    module,
    connectes,
    get s() {
      return s;
    },
    pub: () => module.getPublicState(s) as ReturnType<typeof module.getPublicState> & Record<string, any>,
    prive: (id: string) => module.getPlayerState(s, id) as Record<string, unknown>,
    act: (id: string, type: string, payload: unknown = {}) =>
      appliquer(
        module.handleAction(
          s,
          players.find((p) => p.id === id)!,
          type,
          payload,
          ctx,
        ),
      ),
    hote: (type: string, payload: unknown = {}) => appliquer(module.handleHostAction!(s, type, payload, ctx)),
    /** Laisse filer le temps jusqu’au prochain minuteur. */
    temps() {
      const prochain = [...timers][0];
      if (!prochain) return false;
      timers.delete(prochain[0]);
      now = prochain[1];
      s = module.onTimer(s, prochain[0], ctx);
      return true;
    },
    robots() {
      for (const p of players) {
        const a = module.suggest!(s, p.id, ctx.random, now);
        if (a) expect(b.act(p.id, a.type, a.payload)).toBe('');
      }
    },
  };
  return b;
}

const QCM = { type: 'question', questions: [{ texte: 'Vrai ?', choix: ['A', 'B'], bonne: 1 }] };

describe('Jeux créés : les actions', () => {
  it('question : la bonne réponse marque, et n’est jamais envoyée avant la fin', () => {
    const b = bench([QCM]);
    expect(JSON.stringify(b.pub())).not.toContain('bonne');
    b.act('p0', 'reponse', { valeur: 1 });
    expect(b.act('p0', 'reponse', { valeur: 0 })).toContain('déjà');
    expect(b.act('p1', 'reponse', { valeur: 7 })).toContain('inconnu');
    b.act('p1', 'reponse', { valeur: 0 });
    b.act('p2', 'reponse', { valeur: 0 });
    expect(b.s.phase).toBe('bilan');
    expect(b.pub().mot).toBe('Réponse : B');
    expect(b.s.points).toEqual({ p0: 100, p1: 0, p2: 0 });
    b.temps();
    expect(b.s.phase).toBe('final');
  });

  it('nombre : le plus proche gagne, et un texte est refusé', () => {
    const b = bench([{ type: 'question', forme: 'nombre', questions: [{ texte: 'Combien ?', reponse: '50' }] }]);
    expect(b.act('p0', 'reponse', { valeur: 'beaucoup' })).toContain('nombre');
    b.act('p0', 'reponse', { valeur: '48' });
    b.act('p1', 'reponse', { valeur: '1 000' });
    b.act('p2', 'reponse', { valeur: '52,5' });
    expect(b.s.points).toEqual({ p0: 100, p1: 0, p2: 0 });
  });

  it('texte libre : accents et articles pardonnés ; sans bonne réponse, personne ne marque', () => {
    const b = bench([
      { type: 'question', forme: 'texte', questions: [{ texte: 'Animal ?', reponse: 'Un éléphant' }] },
      { type: 'question', forme: 'ouinon', questions: [{ texte: 'Ça va ?' }] },
    ]);
    b.act('p0', 'reponse', { valeur: 'elephant' });
    b.act('p1', 'reponse', { valeur: 'chat' });
    b.act('p2', 'reponse', { valeur: 'chien' });
    b.temps();
    for (const p of ['p0', 'p1', 'p2']) b.act(p, 'reponse', { valeur: 0 });
    expect(b.s.points).toEqual({ p0: 100, p1: 0, p2: 0 });
  });

  it('écrire puis voter : anonyme, pas pour soi, l’élu est désigné et marque par voix', () => {
    const b = bench([
      { type: 'texte', consignes: ['Une excuse'] },
      { type: 'vote', consigne: 'Le meilleur ?', cible: 'reponses', points: 50 },
      { type: 'gage', gages: ['{joueur} danse'] },
    ]);
    for (const p of ['p0', 'p1', 'p2']) b.act(p, 'reponse', { valeur: `texte de ${p}` });
    expect(b.pub().lignes.every((l: { qui: string | null }) => l.qui === null)).toBe(true);
    b.temps();
    const place = (id: string) => b.pub().choix.indexOf(`texte de ${id}`);
    expect(b.prive('p0').interdit).toBe(place('p0'));
    expect(b.act('p0', 'reponse', { valeur: place('p0') })).toContain('soi-même');
    const vers1 = place('p1');
    const vers0 = place('p0');
    b.act('p0', 'reponse', { valeur: vers1 });
    b.act('p2', 'reponse', { valeur: vers1 });
    b.act('p1', 'reponse', { valeur: vers0 });
    expect(b.s.points).toEqual({ p0: 50, p1: 100, p2: 0 });
    b.temps();
    expect(b.pub().enonce).toBe('Joueur 1 danse');
  });

  it('un vote sur des textes est sauté quand personne n’a écrit', () => {
    const b = bench([
      { type: 'texte', consignes: ['Une excuse'] },
      { type: 'vote', consigne: 'Le meilleur ?', cible: 'reponses' },
    ]);
    b.temps();
    expect(b.pub().mot).toContain('Personne');
    b.temps();
    expect(b.s.phase).toBe('final');
  });

  it('gage : on ne juge pas le sien, et le jeu continue même sans verdict', () => {
    const b = bench([{ type: 'gage', gages: ['Danser'], duree: 30 }]);
    const cible = b.s.designe!;
    expect(b.act(cible, 'verdict', { ok: true })).toContain('son propre');
    expect(b.act(cible, 'suite')).not.toBe('');
    b.temps();
    expect(b.s).toMatchObject({ phase: 'gage', dureeMs: VERDICT_MAX_MS });
    b.temps();
    expect(b.s).toMatchObject({ phase: 'bilan', issue: 'rate' });
    expect(Object.values(b.s.points).every((n) => n === 0)).toBe(true);
  });

  it('gage au vote : la majorité décide, l’égalité ne donne rien', () => {
    const b = bench([{ type: 'gage', gages: ['Danser'], validation: 'vote' }]);
    const juges = ['p0', 'p1', 'p2'].filter((p) => p !== b.s.designe);
    expect(b.act(b.s.designe!, 'reponse', { valeur: 0 })).not.toBe('');
    b.act(juges[0]!, 'reponse', { valeur: 0 });
    b.act(juges[1]!, 'reponse', { valeur: 1 });
    expect(b.s).toMatchObject({ phase: 'bilan', issue: 'egalite' });
  });

  it('roue : sans répétition, toutes les cases passent ; les points ne descendent pas sous zéro', () => {
    const b = bench(
      [
        {
          type: 'roue',
          titre: 'Roue',
          repetition: false,
          cases: [
            { texte: 'A', points: -300 },
            { texte: 'B', points: 100 },
            { texte: 'C' },
            { texte: 'D', actif: false },
          ],
        },
      ],
      { tours: 3 },
    );
    const sorties: string[] = [];
    while (b.s.phase !== 'final') {
      if (b.s.phase === 'tirage') sorties.push(b.s.cases[b.s.gagnante]!.texte);
      b.temps();
    }
    expect(sorties.sort()).toEqual(['A', 'B', 'C']);
    expect(Math.min(...Object.values(b.s.points))).toBeGreaterThanOrEqual(0);
  });

  it('roue des joueurs, et case « gage » : on attend le verdict', () => {
    const b = bench([
      { type: 'roue', titre: 'Qui ?', source: 'joueurs' },
      {
        type: 'roue',
        titre: 'Quoi ?',
        cases: [
          { texte: 'Chanter', gage: true, points: 70 },
          { texte: 'Danser', gage: true, points: 70 },
        ],
      },
    ]);
    b.temps();
    const elu = b.s.designe!;
    b.temps();
    b.temps();
    expect(b.s.phase).toBe('gage');
    b.hote('verdict', { ok: true });
    expect(b.s.points[elu]).toBe(70);
  });

  it('condition : « si c’est raté » ne joue l’étape que dans ce cas', () => {
    const etapes = [
      QCM,
      { type: 'annonce', texte: 'Honte !', si: 'rate' },
      { type: 'annonce', texte: 'Bravo !', si: 'reussi' },
    ];
    for (const [valeur, mot] of [
      [0, 'Honte !'],
      [1, 'Bravo !'],
    ] as const) {
      const b = bench(etapes);
      for (const p of ['p0', 'p1', 'p2']) b.act(p, 'reponse', { valeur });
      b.temps();
      expect(b.pub().enonce).toBe(mot);
      b.temps();
      expect(b.s.phase).toBe('final');
    }
  });

  it('points : doubler, retirer, au dernier', () => {
    const b = bench([
      QCM,
      { type: 'points', qui: 'gagnants', operation: 'doubler' },
      { type: 'points', qui: 'tous', operation: 'retirer', montant: 50 },
    ]);
    b.act('p0', 'reponse', { valeur: 1 });
    b.act('p1', 'reponse', { valeur: 0 });
    b.act('p2', 'reponse', { valeur: 0 });
    b.temps();
    expect(b.s.points.p0).toBe(200);
    b.temps();
    expect(b.s.points).toEqual({ p0: 150, p1: 0, p2: 0 });
  });

  it('manuel : rien ne bouge sans « Suivant » ; automatique : un téléphone ne peut pas passer', () => {
    const etapes = [
      { type: 'annonce', texte: 'Un' },
      { type: 'annonce', texte: 'Deux' },
    ];
    const m = bench(etapes, { mode: 'manuel' });
    expect(m.pub().attendSuite).toBe(true);
    expect(m.temps()).toBe(false);
    expect(m.act('p1', 'suite')).toBe('');
    expect(m.pub().enonce).toBe('Deux');
    const a = bench(etapes, { mode: 'auto' });
    expect(a.act('p1', 'suite')).not.toBe('');
    expect(a.hote('suite')).toBe('');
  });

  it('« chacun son tour » passe tout le monde avant de recommencer', () => {
    const b = bench([{ type: 'joueur', comment: 'chacun' }], { tours: 3 });
    const vus = new Set<string>();
    while (b.s.phase !== 'final') {
      vus.add(b.s.designe!);
      b.temps();
    }
    expect(vus.size).toBe(3);
  });

  it('un joueur déconnecté ne bloque pas une réponse', () => {
    const b = bench([QCM]);
    b.connectes.delete('p2');
    b.act('p0', 'reponse', { valeur: 1 });
    b.act('p1', 'reponse', { valeur: 1 });
    expect(b.s.phase).toBe('bilan');
  });
});

it('un jeu qui mélange tout va toujours jusqu’au bout, avec des robots ou sans personne', () => {
  const etapes = [
    { type: 'annonce', texte: 'Go', rebours: true },
    { type: 'joueur', comment: 'choix' },
    QCM,
    { type: 'texte', consignes: ['a', 'b'] },
    { type: 'vote', consigne: 'v', cible: 'reponses' },
    { type: 'vote', consigne: 'v', cible: 'joueurs', anonyme: false },
    { type: 'vote', consigne: 'v', cible: 'ouinon' },
    {
      type: 'roue',
      titre: 'r',
      cases: [
        { texte: 'x', gage: true },
        { texte: 'y', points: -20 },
      ],
      si: 'rate',
    },
    { type: 'gage', gages: ['g'], qui: 'tous', validation: 'vote' },
    { type: 'gage', gages: ['g'], qui: 'hasard', validation: 'aucune' },
    { type: 'joueur', comment: 'precedent' },
    { type: 'points', qui: 'dernier' },
  ];
  for (const robots of [true, false]) {
    const b = bench(etapes, { tours: 4 }, 4);
    let n = 0;
    while (b.s.phase !== 'final' && n++ < 2000) {
      b.pub();
      if (robots) b.robots();
      if (b.s.phase !== 'final' && !b.temps()) throw new Error(`Bloqué en ${b.s.phase}`);
    }
    expect(b.s.phase).toBe('final');
    expect(b.module.calculateScores(b.s)).toHaveLength(4);
  }
});
