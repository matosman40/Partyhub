import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { forgetDrawn } from '../common/deck.js';
import { doublage, ELAN_MS, POINTS_ETOILE, POINTS_VOIX, TEXTE_MAX, VOIX_MAX_CHARS } from '../doublage/module.js';
import { BANQUE, decouper, lireSrt, paroles, souffler } from '../doublage/decoupe.js';
import { FILMS, FONDS } from '../doublage/films.js';
import { dureeMs, FOND_DU_STYLE, SCENES, STYLES } from '../doublage/scenes.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { repliqueA } from '../doublage/client/types.js';
import { wav8 } from '../doublage/client/voix.js';

const SON = 'data:audio/webm;codecs=opus;base64,AAAA';

function bench(n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 7;
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const res = doublage.start(doublage.initialize({ ...doublage.defaultSettings, ...settings }, players, ctx), ctx);
  if (!res.ok) throw new Error(res.error);
  let s = res.state;
  const act = (id: string, type: string, payload: unknown = {}) => {
    const r = doublage.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (r.ok) s = r.state;
    return r.ok;
  };
  const tv = (type: string, cle = s.cle) => {
    const r = doublage.handleHostAction!(s, type, { cle }, ctx);
    if (r.ok) s = r.state;
    return r.ok;
  };
  const wait = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > end) break;
      timers.delete(next[0]);
      now = Math.max(now, next[1]);
      s = doublage.onTimer(s, next[0], ctx);
    }
    now = end;
  };
  const jusqua = (phase: string) => {
    for (let i = 0; i < 4000 && s.phase !== phase; i++) wait(100);
    expect(s.phase).toBe(phase);
  };
  /** Amène la scène en cours jusqu’à la prise. */
  const prise = (micro = true) => {
    tv('charge');
    jusqua('preparation');
    for (const id of Object.values(s.roles)) act(id, 'pret', { textes: [], micro });
    expect(s.phase).toBe('doublage');
  };
  return {
    act,
    tv,
    wait,
    jusqua,
    prise,
    recevoir: (scenes: unknown) => {
      s = doublage.completeJob!(s, s.filmsJob!, { ok: true, value: scenes }, ctx);
    },
    get s() {
      return s;
    },
    get pub() {
      return doublage.getPublicState(s) as ReturnType<typeof import('../doublage/module.js').doublage.getPublicState>;
    },
    public_: () => players.map((p) => p.id).filter((id) => !Object.values(s.roles).includes(id)),
  };
}

beforeEach(forgetDrawn);

describe('Scènes à doubler', () => {
  it('chaque scène a deux voix, des répliques dans l’ordre et un texte tenable', () => {
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(SCENES.length);
    for (const s of SCENES) {
      expect(new Set(s.repliques.map((r) => r[0])), s.id).toEqual(new Set(['A', 'B']));
      expect(dureeMs(s), s.id).toBeLessThanOrEqual(28_500);
      expect(s.repliques.length, s.id).toBeLessThanOrEqual(12);
      let avant = s.debut;
      for (const [, debut, fin, texte] of s.repliques) {
        expect(debut, `${s.id} ${texte}`).toBeGreaterThanOrEqual(avant);
        expect(fin).toBeGreaterThan(debut);
        // Au-delà de dix-neuf caractères par seconde, personne ne suit.
        expect(texte.length / (fin - debut), `${s.id} « ${texte} »`).toBeLessThanOrEqual(19);
        expect(texte.length).toBeLessThanOrEqual(TEXTE_MAX);
        expect(texte, texte).not.toContain("'");
        avant = fin;
      }
      expect(s.fin, s.id).toBeGreaterThanOrEqual(avant);
    }
  });
  it('les films viennent de Wikimedia Commons', () => {
    for (const f of Object.values(FILMS)) expect(f.url).toMatch(/^https:\/\/upload\.wikimedia\.org\/.+\.webm$/);
  });
});

describe('Doublage sauvage', () => {
  it('attend que la TV ait chargé le film, puis enchaîne projection, loge et prise', () => {
    const b = bench(4);
    expect(b.s.phase).toBe('casting');
    b.wait(12_000);
    expect(b.s.phase).toBe('casting');
    b.tv('charge');
    b.wait(1600);
    expect(b.s.phase).toBe('projection');
    b.jusqua('preparation');
    const [a, c] = [b.s.roles.A, b.s.roles.B];
    expect(b.act(b.public_()[0]!, 'pret', { textes: [], micro: true })).toBe(false);
    b.act(a, 'pret', { textes: ['Ma réplique à moi'], micro: true });
    expect(b.s.phase).toBe('preparation');
    b.act(c, 'pret', { textes: [], micro: true });
    expect(b.s.phase).toBe('doublage');
    expect(b.s.dureeMs).toBe(ELAN_MS + dureeMs(b.s.scene!));
    const textes = b.pub.scene.repliques.filter((r: { role: string }) => r.role === 'A');
    expect(textes[0].texte).toBe('Ma réplique à moi');
  });

  it('rejoue la scène avec les voix, sans les envoyer aux téléphones, puis note', () => {
    const b = bench(4);
    b.prise();
    b.jusqua('doublage');
    b.wait(b.s.dureeMs + 300);
    const { A, B } = b.s.roles;
    b.act(A, 'voix', { dataUrl: SON, debut: -3900 });
    expect(b.s.phase).toBe('doublage');
    b.act(B, 'voix', { dataUrl: SON, debut: -3800 });
    expect(b.s.phase).toBe('rediffusion');
    expect(JSON.stringify(b.pub)).not.toContain('base64');
    expect(JSON.stringify(doublage.getPlayerState(b.s, A))).not.toContain('base64');
    expect((doublage.getHostState(b.s) as { voix: { A: { debut: number } } }).voix.A.debut).toBe(-3900);
    b.tv('fini');
    expect(b.s.phase).toBe('vote');
    expect(b.act(A, 'note', { etoiles: 5 })).toBe(false);
    const [j1, j2] = b.public_();
    expect(b.act(j1!, 'note', { etoiles: 4 })).toBe(false);
    b.act(j1!, 'note', { etoiles: 4, voix: 'A' });
    b.act(j2!, 'note', { etoiles: 4, voix: 'A' });
    expect(b.s.phase).toBe('bilan');
    const rang = doublage.calculateScores(b.s);
    expect(rang.find((e) => e.playerId === A)!.points).toBe(4 * POINTS_ETOILE + POINTS_VOIX);
    expect(rang.find((e) => e.playerId === B)!.points).toBe(4 * POINTS_ETOILE);
    expect(b.pub.meilleureVoix).toBe(A);
  });

  it('une voix qui n’arrive jamais ne bloque pas la soirée', () => {
    const b = bench(3);
    b.prise();
    b.wait(b.s.dureeMs + 300);
    b.act(b.s.roles.A, 'voix', { dataUrl: SON, debut: 0 });
    b.wait(10_000);
    expect(b.s.phase).toBe('rediffusion');
  });

  it('sans aucun micro, passe directement aux notes', () => {
    const b = bench(3);
    b.prise(false);
    b.wait(b.s.dureeMs + 100);
    expect(b.s.phase).toBe('vote');
  });

  it('à deux, chacun note l’autre', () => {
    const b = bench(2);
    b.prise(false);
    b.jusqua('vote');
    b.act(b.s.roles.A, 'note', { etoiles: 5 });
    b.act(b.s.roles.B, 'note', { etoiles: 1 });
    expect(b.s.bilan).toEqual({ A: 1, B: 5 });
  });

  it('change de scène quand un film ne se lit pas, et renonce après trois échecs', () => {
    const b = bench(3);
    const premiere = b.s.scene!.id;
    const cle = b.s.cle;
    b.tv('refus');
    expect(b.s.scene!.id).not.toBe(premiere);
    // Ce film ne se lit pas : la suite vient d’un autre.
    expect(b.s.scene!.film).not.toBe(SCENES.find((x) => x.id === premiere)!.film);
    // Réponse tardive d’une vidéo précédente : ignorée.
    b.tv('refus', cle);
    expect(b.s.echecs).toBe(1);
    b.tv('refus');
    b.wait(26_000);
    expect(b.s.phase).toBe('final');
    expect(b.pub.panne).toBe(true);
  });

  it('repasse la meilleure scène avant le classement', () => {
    const b = bench(3, { passages: 1 });
    const jouer = (note: number) => {
      b.prise();
      b.wait(b.s.dureeMs + 300);
      for (const id of Object.values(b.s.roles)) b.act(id, 'voix', { dataUrl: SON, debut: 0 });
      b.tv('fini');
      const nom = b.s.scene!.id;
      for (const id of b.public_()) b.act(id, 'note', { etoiles: note, voix: 'B' });
      b.wait(8100);
      return nom;
    };
    const bonne = jouer(5);
    jouer(2);
    expect(b.s.phase).toBe('palme');
    expect(b.s.scene!.id).toBe(bonne);
    b.tv('charge');
    b.tv('fini');
    expect(b.s.phase).toBe('prix');
    expect(b.pub.palmares.scenes).toHaveLength(2);
    expect(b.pub.palmares.vedettes.length).toBeGreaterThan(0);
    b.wait(15_000);
    expect(b.s.phase).toBe('final');
  });

  it.each([2, 3, 4, 12])('donne autant de passages comptés à chacun, à %i joueurs, et finit', (n) => {
    const b = bench(n);
    for (let i = 0; i < 900 && b.s.phase !== 'final'; i++) {
      if (b.s.phase === 'casting') b.prise(false);
      b.wait(5000);
    }
    expect(b.s.phase).toBe('final');
    // Les duos changent : à trois et plus, personne ne joue toujours avec la même personne.
    if (n > 2) expect(Object.keys(b.s.duos).length).toBeGreaterThan(1);
    for (let i = 0; i < n; i++) expect(b.s.joues[`p${i}`]).toBeGreaterThanOrEqual(2);
  });

  it('un public partagé donne une égalité, et le prix est remis quand même', () => {
    const b = bench(4, { passages: 1 });
    for (let k = 0; k < 2; k++) {
      b.prise(false);
      b.jusqua('vote');
      const [j1, j2] = b.public_();
      b.act(j1!, 'note', { etoiles: 3, voix: 'A' });
      b.act(j2!, 'note', { etoiles: 3, voix: 'B' });
      expect(b.pub.meilleureVoix).toBeNull();
      b.wait(8100);
    }
    expect(b.s.phase).toBe('prix');
    expect(b.pub.palmares.vedettes).toHaveLength(4);
  });

  it('refuse les données abusives', () => {
    const b = bench(2);
    b.tv('charge');
    b.jusqua('preparation');
    expect(b.act('p0', 'pret', { textes: ['x'.repeat(TEXTE_MAX + 1)], micro: true })).toBe(false);
    b.act('p0', 'pret', { textes: [], micro: true });
    b.act('p1', 'pret', { textes: [], micro: true });
    expect(b.act('p0', 'voix', { dataUrl: 'https://exemple.fr/a.mp3', debut: 0 })).toBe(false);
    expect(b.act('p0', 'voix', { dataUrl: SON, debut: Number.NaN })).toBe(false);
  });
});

const SRT = Array.from({ length: 40 }, (_, i) => {
  const t = 60 + i * 3;
  const h = (x: number) => `00:${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')},100`;
  return `${i + 1}\n${h(t)} --> ${h(t + 2)}\n${i % 3 === 0 ? 'Where is it?' : 'It is over there.'}`;
}).join('\n\n');

describe('Découpage automatique', () => {
  it('lit un fichier de sous-titres, même sans millisecondes ou abîmé', () => {
    const t = lireSrt(
      '1\r\n00:01:46 --> 00:01:48\r\nHello\r\n\r\nn’importe quoi\r\n\r\n2\r\n0:02:00,5 --> 0:02:01.250\r\n<i>Yes?</i>',
    );
    expect(t).toEqual([
      { debut: 106, fin: 108, texte: 'Hello' },
      { debut: 120.5, fin: 121.25, texte: 'Yes?' },
    ]);
  });

  it('partage les répliques entre deux voix', () => {
    const p = paroles([
      { debut: 0, fin: 2, texte: 'Who is it?' },
      { debut: 2.2, fin: 4, texte: '- Me.\n- Who?' },
      { debut: 4.2, fin: 6, texte: 'The man who' },
      { debut: 6.1, fin: 8, texte: 'was here.' },
    ]);
    expect(p.map((x) => x.role)).toEqual(['B', 'A', 'B', 'A']);
    expect(p[3]).toMatchObject({ debut: 4.2, fin: 8 });
  });

  it('découpe des scènes courtes, à deux voix, sans se chevaucher', () => {
    const scenes = decouper('charade', lireSrt(SRT));
    expect(scenes.length).toBeGreaterThanOrEqual(4);
    let avant = 0;
    for (const s of scenes) {
      expect(s.fin - s.debut).toBeGreaterThanOrEqual(14);
      expect(s.fin - s.debut).toBeLessThanOrEqual(28);
      expect(s.repliques[0]![0]).toBe('A');
      expect(new Set(s.repliques.map((r) => r[0])).size).toBe(2);
      expect(s.repliques[0]![1]).toBeGreaterThanOrEqual(avant);
      avant = s.repliques[s.repliques.length - 1]![2];
    }
  });

  it('écarte les passages qui n’ont rien à faire dans une soirée', () => {
    expect(decouper('charade', lireSrt(SRT.replaceAll('over there', 'about suicide')))).toEqual([]);
  });

  it('souffle un texte à la bonne longueur, sans se répéter', () => {
    const s = decouper('charade', lireSrt(SRT))[0]!;
    const textes = souffler(s.repliques, BANQUE, new Set(), () => 0.4);
    expect(new Set(textes).size).toBe(textes.length);
    s.repliques.forEach(([, debut, fin, genre], i) => {
      expect(textes[i]!.length / (fin - debut)).toBeLessThanOrEqual(19);
      expect(textes[i]!.endsWith('?')).toBe(genre === '?');
    });
  });

  it('une banque propre : pas de doublon, pas d’apostrophe droite, des questions qui en sont', () => {
    const tout = [...BANQUE.questions, ...BANQUE.repliques];
    expect(new Set(tout).size).toBe(tout.length);
    for (const t of tout) {
      expect(t).not.toContain("'");
      expect(t.length).toBeLessThanOrEqual(TEXTE_MAX);
    }
    for (const q of BANQUE.questions) expect(q).toMatch(/[?!]$/);
  });

  it('mêle les scènes découpées aux scènes écrites, sans jamais répéter', () => {
    const b = bench(6);
    const autos = decouper('charade', lireSrt(SRT));
    b.recevoir(autos);
    const vues: string[] = [];
    for (let i = 0; i < 2000 && b.s.phase !== 'final'; i++) {
      if (b.s.phase === 'casting') {
        vues.push(b.s.scene!.id);
        b.prise(false);
      }
      b.wait(3000);
    }
    expect(b.s.phase).toBe('final');
    expect(new Set(vues).size).toBe(vues.length);
    expect(vues.filter((id) => id.startsWith('charade-')).length).toBeGreaterThanOrEqual(2);
    expect(vues.some((id) => !id.startsWith('charade-'))).toBe(true);
  });

  it('chaque musique d’ambiance existe, et chaque style cité aussi', () => {
    for (const f of FONDS)
      expect(existsSync(join(import.meta.dirname, `../../../web/public/sons/ambiance-${f}.mp3`)), f).toBe(true);
    for (const [style, fond] of Object.entries(FOND_DU_STYLE)) {
      expect(STYLES).toContain(style);
      expect(FONDS).toContain(fond);
    }
  });
});

describe('Outils du doublage', () => {
  it('dit quelle réplique est en cours', () => {
    const r = [
      { role: 'A' as const, debut: 1000, fin: 2000, texte: '' },
      { role: 'B' as const, debut: 2100, fin: 3000, texte: '' },
    ];
    expect([0, 1000, 2050, 2500, 3100].map((p) => repliqueA(r, p))).toEqual([-1, 0, 1, 1, -1]);
  });
  it('réduit une voix trop lourde sous le plafond d’envoi', () => {
    const wav = wav8(new Float32Array(48_000 * 32).fill(0.5), 48_000);
    expect((wav.length * 4) / 3 + 40).toBeLessThanOrEqual(VOIX_MAX_CHARS);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(wav[44]).toBeGreaterThan(185);
  });
});
