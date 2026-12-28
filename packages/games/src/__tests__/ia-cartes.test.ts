import { describe, expect, it, vi } from 'vitest';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { cartesRecues, demandeIa, meler, trierIa, type RecettesIa } from '../common/ia-cartes.js';
import { zeroDignite } from '../zero-dignite/module.js';
import { mortDeRire } from '../mort-de-rire/module.js';
import { derniereTournee } from '../derniere-tournee/module.js';
import { surLeFront } from '../sur-le-front/module.js';
import { patateChaude } from '../patate-chaude/module.js';
import { ethylotest } from '../ethylotest/module.js';

const RECETTES: RecettesIa = {
  aveux: { quoi: 'Une question.', exemples: ['Déjà vu ?'], combien: 2, max: 40, valide: (c) => c.includes('?') },
};

describe('tri des cartes de l’IA', () => {
  it('écarte ce qui est trop long, déjà connu, en double, hors format ou interdit', () => {
    const { aveux } = trierIa(
      {
        aveux: [
          'deja vu ?',
          'Qui a menti à un enfant ?',
          'Sans question',
          'x'.repeat(41) + '?',
          42,
          "  Qui  a vomi à l'église ?",
          'Qui a vomi à l’église ?',
          'Qui a <b>triché</b> ?',
          'Qui ronfle au bureau ?',
          'Une de trop ?',
        ],
      },
      RECETTES,
    );
    expect(aveux).toEqual(['Qui a vomi à l’église ?', 'Qui ronfle au bureau ?']);
  });

  it('résiste à une réponse sans rapport', () => {
    for (const brut of [null, [], 'non', { aveux: 'non' }, { autre: [] }]) expect(trierIa(brut, RECETTES)).toEqual({});
    expect(cartesRecues({ ok: false, error: 'panne' } as never)).toEqual({});
  });

  it('alterne cartes inédites et cartes fournies', () => {
    expect(meler(['a', 'b'], ['1', '2', '3'])).toEqual(['a', '1', 'b', '2', '3']);
    expect(meler(undefined, ['1'])).toEqual(['1']);
    expect(demandeIa(RECETTES, () => 0.5)).toContain('"aveux" : 2 cartes');
  });
});

const JEUX = [zeroDignite, mortDeRire, derniereTournee, surLeFront, patateChaude, ethylotest] as Array<
  GameModule<any, any>
>;

describe.each(JEUX.map((jeu) => [jeu.manifest.id, jeu] as const))('cartes inédites : %s', (_id, jeu) => {
  const players: PlayerRef[] = ['Zorglub', 'Quetsche', 'Barnabé', 'Philomène'].map((name, i) => ({
    id: `p${i}`,
    name,
  }));
  function partie(complete?: (r: { system: string; user: string }) => Promise<string>) {
    let seed = 7;
    const ctx = {
      now: () => 1_000_000,
      schedule: () => {},
      cancel: () => {},
      random: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
      connectedPlayerIds: () => players.map((p) => p.id),
      ...(complete ? { ai: { available: () => true, complete } } : {}),
    } as unknown as GameContext;
    const res = jeu.start(jeu.initialize(jeu.defaultSettings, players, ctx), ctx);
    if (!res.ok) throw new Error(res.error);
    return { ctx, s: res.state };
  }

  it('demande une seule fois, sans envoyer de prénom, et garde des cartes', async () => {
    const complete = vi.fn(async ({ user }: { user: string }) => {
      // Chaque exemple cité, légèrement modifié, a le format voulu.
      const out: Record<string, string[]> = {};
      for (const [, nom, exemples] of user.matchAll(/- "(\w+)" : .*?Exemples du ton : (.*)/g))
        out[nom!] = (JSON.parse(`[${exemples}]`) as string[]).map((e) => e.replace(/(\S+)$/, 'zut $1'));
      return JSON.stringify(out);
    });
    const { ctx, s } = partie(complete);
    const job = jeu.pendingJob!(s)!;
    expect(job.kind).toBe('cartes-ia');
    const value = await jeu.runJob!(job, ctx, new AbortController().signal);
    expect(Object.values(value as Record<string, string[]>).every((l) => l.length > 0)).toBe(true);
    const envoi = JSON.stringify(complete.mock.calls);
    for (const p of players) expect(envoi).not.toContain(p.name);
    const apres = jeu.completeJob!(s, job.id, { ok: true, value } as never, ctx);
    expect(jeu.pendingJob!(apres)).toBeNull();
    expect(JSON.stringify(apres)).toContain('zut ');
    expect(apres.phase).toBe(s.phase);
  });

  it('sans fournisseur ou en cas de panne, la partie continue avec les cartes fournies', async () => {
    const { ctx, s } = partie();
    const job = jeu.pendingJob!(s)!;
    expect(await jeu.runJob!(job, ctx, new AbortController().signal)).toBeNull();
    const apres = jeu.completeJob!(s, job.id, { ok: false, error: 'panne' } as never, ctx);
    expect(jeu.pendingJob!(apres)).toBeNull();
    expect(apres.phase).toBe(s.phase);
    expect(jeu.completeJob!(s, 'autre', { ok: true, value: {} } as never, ctx)).toBe(s);
  });
});
