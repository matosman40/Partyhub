/** Notes des épreuves, de 0 (épave) à 100 (statue). Fonctions pures : aucun accès au téléphone. */

export type EpreuveId = 'statue' | 'plateau' | 'doigt' | 'phrase';

/** Décompte sur le téléphone, avant la mesure. */
export const PRISE_MS = 3000;
export const MESURE_MS: Record<Exclude<EpreuveId, 'phrase'>, number> = {
  statue: 12_000,
  plateau: 15_000,
  doigt: 20_000,
};

const borne = (v: number) => Math.round(Math.min(100, Math.max(0, v)));

/** Tremblement : écart moyen autour de la pose tenue, et accélération moyenne (m/s²). */
export class Statue {
  private xs: number[] = [];
  private ys: number[] = [];
  private accel = 0;
  private accels = 0;

  feed(x: number, y: number, accel: number | null): void {
    this.xs.push(x);
    this.ys.push(y);
    if (accel !== null) {
      this.accel += accel;
      this.accels++;
    }
  }

  get mesures(): number {
    return this.xs.length;
  }

  note(): number {
    if (this.xs.length === 0) return 0;
    const ecart = (list: number[]) => {
      const mean = list.reduce((a, b) => a + b, 0) / list.length;
      return list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length;
    };
    // 1 vaut 35 degrés : 0,25 correspond à presque 9 degrés d’écart, une vraie tempête.
    const pose = Math.min(1, Math.sqrt(ecart(this.xs) + ecart(this.ys)) / 0.25);
    const force = this.accels > 0 ? Math.min(1, this.accel / this.accels / 2.5) : pose;
    return borne(100 * (1 - 0.6 * pose - 0.4 * force));
  }
}

/** Le verre se renverse au-delà de cet angle (degrés). */
export const ANGLE_LIBRE = 10;
/** Tour demandé pendant l’épreuve du plateau, avec une marge (degrés). */
export const TOUR_MIN = 270;
const SANS_TOUR_MAX = 40;

/** Plateau : le téléphone à plat porte un verre. Plus il penche, plus le verre se vide. */
export class Plateau {
  /** Ce qu’il reste dans le verre, de 0 à 1. */
  reste = 1;
  private last: number | null = null;

  /** `face` : 1 à plat, écran vers le ciel ; 0 à la verticale. */
  feed(face: number, t: number): void {
    const dt = this.last === null ? 0 : Math.min(200, t - this.last);
    this.last = t;
    const angle = (Math.acos(Math.min(1, Math.max(-1, face))) * 180) / Math.PI;
    if (angle > ANGLE_LIBRE) this.reste = Math.max(0, this.reste - ((angle - ANGLE_LIBRE) / 15) * 0.5 * (dt / 1000));
  }

  /** `tour` : degrés tournés, ou null si le téléphone ne donne pas le cap. Rester immobile plafonne la note. */
  note(tour: number | null): number {
    const note = this.reste * 100;
    return borne(tour !== null && tour < TOUR_MIN ? Math.min(SANS_TOUR_MAX, note) : note);
  }
}

export const CIBLES = 10;

/** Doigt : temps moyen par cible touchée, moins les appuis à côté ; les cibles manquées comptent zéro. */
export function noteDoigt(touchees: number, tempsMs: number, rates: number): number {
  if (touchees === 0) return 0;
  const moyen = tempsMs / touchees;
  const vitesse = 1 - Math.min(1, Math.max(0, (moyen - 550) / 1500));
  return borne((touchees / CIBLES) * (25 + 75 * vitesse) - rates * 5);
}

/** Avis des autres sur la phrase. */
export const AVIS = { net: 100, pateux: 55, martien: 10 } as const;
export type Avis = keyof typeof AVIS;

export function moyenne(notes: Array<number | null | undefined>): number | null {
  const list = notes.filter((n): n is number => typeof n === 'number');
  return list.length === 0 ? null : Math.round(list.reduce((a, b) => a + b, 0) / list.length);
}

/** Rang du diagnostic, de 0 (frais) à 4 (épave). */
export function palier(note: number): number {
  return note >= 85 ? 0 : note >= 68 ? 1 : note >= 48 ? 2 : note >= 28 ? 3 : 4;
}
