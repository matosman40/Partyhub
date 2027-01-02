import { randomBytes } from 'node:crypto';
import { createScenarioGame } from '@partyhub/games';
import {
  brouillonSchema,
  SCENARIO_FORMAT,
  SCENARIO_OCTETS_MAX,
  SCENARIOS_PAR_PROFIL,
  scenarioExportSchema,
  scenarioSchema,
  type GameModule,
  type JeuCree,
  type Scenario,
} from '@partyhub/shared';
import type { ScenarioRow, Store } from '../db/store.js';
import { setCustomGames } from '../games-registry.js';

/** Préfixe des jeux créés par les joueurs. La version d’essai d’un brouillon ajoute ce suffixe. */
export const SCENARIO_PREFIX = 'perso-';
const ESSAI = '-essai';

/** Refus expliqué au joueur, avec le code HTTP à renvoyer. */
export class ScenarioError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const lire = (json: string | null) => {
  if (json === null) return null;
  try {
    return brouillonSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
};

/**
 * Jeux créés par les joueurs depuis leur profil. Le brouillon s’enregistre à chaque modification ; la version publiée
 * est une copie figée, que seul « Publier » remplace. Chaque profil ne voit et ne modifie que ses jeux.
 */
export class ScenarioService {
  private readonly modules = new Map<string, GameModule[]>();

  constructor(private readonly store: Store) {
    this.reload();
  }

  /** Relit tous les jeux : au démarrage, après une restauration, ou quand un profil disparaît avec les siens. */
  reload(): void {
    this.modules.clear();
    for (const row of this.store.listScenarios()) this.preparer(row);
    this.inscrire();
  }

  private inscrire(): void {
    setCustomGames('scenarios', [...this.modules.values()].flat());
  }

  /** Construit la version publiée et la version d’essai d’un jeu. Un contenu illisible ne bloque rien. */
  private preparer(row: ScenarioRow): void {
    const auteur = this.store.profileName(row.ownerId);
    const construire = (json: string | null, id: string, listed: boolean): GameModule[] => {
      const jeu = scenarioSchema.safeParse(lire(json));
      return jeu.success ? [createScenarioGame(jeu.data, { id, auteur, listed, version: row.version })] : [];
    };
    this.modules.set(row.id, [
      ...construire(row.published, row.id, true),
      ...construire(row.draft, `${row.id}${ESSAI}`, false),
    ]);
  }

  private actualiser(id: string): void {
    const row = this.store.getScenario(id);
    if (row) this.preparer(row);
    else this.modules.delete(id);
    this.inscrire();
  }

  private vue(row: ScenarioRow): JeuCree | null {
    const jeu = lire(row.draft);
    if (!jeu) return null;
    return {
      id: row.id,
      essai: scenarioSchema.safeParse(jeu).success ? `${row.id}${ESSAI}` : null,
      publie: row.published === null ? null : row.id,
      version: row.version,
      aPublier: row.published !== row.draft,
      modifie: row.updatedAt,
      jeu: jeu as Scenario,
    };
  }

  /** Jeu de ce profil. Celui d’un autre n’existe pas, vu d’ici. */
  private leSien(ownerId: string, id: string): ScenarioRow {
    const row = this.store.getScenario(id);
    if (!row || row.ownerId !== ownerId) throw new ScenarioError('Jeu introuvable.', 404);
    return row;
  }

  private valider(input: unknown): string {
    if (JSON.stringify(input ?? null).length > SCENARIO_OCTETS_MAX)
      throw new ScenarioError('Ce jeu est trop gros. Retirez quelques lignes ou quelques étapes.', 413);
    const lu = brouillonSchema.safeParse(input);
    if (!lu.success) throw new ScenarioError(lu.error.issues[0]?.message ?? 'Jeu illisible.');
    return JSON.stringify(lu.data);
  }

  lister(ownerId: string): JeuCree[] {
    return this.store
      .listScenarios(ownerId)
      .flatMap((row) => this.vue(row) ?? [])
      .sort((a, b) => b.modifie.localeCompare(a.modifie));
  }

  voir(ownerId: string, id: string): JeuCree {
    const vue = this.vue(this.leSien(ownerId, id));
    if (!vue) throw new ScenarioError('Ce jeu est illisible.', 422);
    return vue;
  }

  creer(ownerId: string, input: unknown): JeuCree {
    const draft = this.valider(input);
    if (this.store.listScenarios(ownerId).length >= SCENARIOS_PAR_PROFIL)
      throw new ScenarioError(`${SCENARIOS_PAR_PROFIL} jeux au plus par profil. Supprimez-en un.`, 409);
    const id = `${SCENARIO_PREFIX}${randomBytes(6).toString('hex')}`;
    this.store.insertScenario(id, ownerId, draft);
    // Sur une installation neuve, les jeux sont éteints par défaut : ceux qu’on crée sont allumés.
    this.store.setGameEnabled(id, true);
    this.store.setGameEnabled(`${id}${ESSAI}`, true);
    this.actualiser(id);
    return this.voir(ownerId, id);
  }

  enregistrer(ownerId: string, id: string, input: unknown): JeuCree {
    this.leSien(ownerId, id);
    this.store.updateScenarioDraft(id, this.valider(input));
    this.actualiser(id);
    return this.voir(ownerId, id);
  }

  publier(ownerId: string, id: string): JeuCree {
    const row = this.leSien(ownerId, id);
    const jeu = scenarioSchema.safeParse(lire(row.draft));
    if (!jeu.success) throw new ScenarioError(jeu.error.issues[0]?.message ?? 'Ce jeu n’est pas prêt.');
    this.store.publishScenario(id, row.draft);
    this.actualiser(id);
    return this.voir(ownerId, id);
  }

  retirer(ownerId: string, id: string): JeuCree {
    this.leSien(ownerId, id);
    this.store.publishScenario(id, null);
    this.actualiser(id);
    return this.voir(ownerId, id);
  }

  dupliquer(ownerId: string, id: string): JeuCree {
    const { jeu } = this.voir(ownerId, id);
    const suffixe = ' (copie)';
    return this.creer(ownerId, { ...jeu, nom: `${jeu.nom.slice(0, 40 - suffixe.length)}${suffixe}` });
  }

  supprimer(ownerId: string, id: string): void {
    this.leSien(ownerId, id);
    this.store.deleteScenario(id);
    this.store.forgetGame(`${id}${ESSAI}`);
    this.actualiser(id);
  }

  exporter(ownerId: string, id: string) {
    return { format: SCENARIO_FORMAT, version: 1 as const, jeu: this.voir(ownerId, id).jeu };
  }

  /** Crée un brouillon à partir d’un fichier exporté, ici ou ailleurs. */
  importer(ownerId: string, input: unknown): JeuCree {
    const lu = scenarioExportSchema.safeParse(input);
    if (!lu.success) throw new ScenarioError('Ce fichier n’est pas un jeu exporté par PartyHub.');
    return this.creer(ownerId, lu.data.jeu);
  }
}
