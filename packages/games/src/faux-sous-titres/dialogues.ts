import type { Scene } from '../doublage/scenes.js';

/**
 * Les répliques déjà écrites. Aucune ne dit de quoi l’on parle : c’est la réplique du joueur, et elle seule, qui donne
 * son sens à toute la scène.
 */

/** Pour planter le mystère, avant la question. */
export const OUVERTURES: readonly string[] = [
  'On m’a tout raconté.',
  'Ne mentez pas.',
  'Je sais ce que vous avez fait.',
  'Fermez la porte.',
  'Pas un mot à ma femme.',
  'Il faut qu’on parle.',
  'J’ai trouvé ça sous le lit.',
  'Ça fait trois jours que ça dure.',
  'Je n’en peux plus.',
  'Vous étiez pourtant prévenu.',
  'Tout le monde en parle, au village.',
  'Le médecin a été très clair.',
  'Bon. Respirez.',
  'Regardez-moi dans les yeux.',
  'Je l’ai vu de mes propres yeux.',
  'C’est encore pire que la dernière fois.',
  'La police sera là dans cinq minutes.',
  'Maman ne doit jamais savoir.',
];

/** Juste avant la réplique à inventer : une question qui accepte n’importe quelle réponse. */
export const QUESTIONS: readonly string[] = [
  'Alors ?',
  'Pourquoi ?',
  'C’était quoi, ce bruit ?',
  'Qu’est-ce que vous avez là ?',
  'Vous l’avez mis où ?',
  'Et vous faites ça souvent ?',
  'Comment c’est arrivé ?',
  'Qu’est-ce qu’il vous a dit ?',
  'C’est quoi, cette odeur ?',
  'Vous avez une explication ?',
  'Qu’est-ce qui vous a pris ?',
  'Vous faisiez quoi, tout nu, dehors ?',
  'Vous voulez vraiment savoir ce que j’en pense ?',
  'Qu’est-ce que je vais dire aux enfants ?',
  'Et elle a réagi comment, votre mère ?',
  'C’est quoi, votre secret ?',
  'Qu’est-ce que vous lui avez fait ?',
  'Pourquoi vous me regardez comme ça ?',
  'Je peux faire quelque chose pour vous ?',
  'Quel est votre dernier souhait ?',
  'Vous cachez quoi, sous ce manteau ?',
  'Et ça vous fait mal quand j’appuie ?',
];

/** Après la réplique inventée : une réaction qui va avec tout. */
export const CHUTES: readonly string[] = [
  'Ah.',
  'Encore ?',
  'J’en étais sûr.',
  'Devant tout le monde ?',
  'Et c’est légal, ça ?',
  'Moi aussi, une fois.',
  'Ça explique l’odeur.',
  'Je préférais ne pas savoir.',
  'Comme mon père.',
  'Vous me dégoûtez. Continuez.',
  'Combien ?',
  'Et le chien, il a tout vu ?',
  'C’est exactement ce qu’a dit le curé.',
  'Bon. On ne le dira à personne.',
  'Je vais quand même devoir appeler quelqu’un.',
  'C’est la plus belle chose qu’on m’ait dite.',
  'Je savais bien que j’aurais dû rester couché.',
  'Vous pouvez répéter, mais plus lentement ?',
  'À votre âge ?',
  'Dans ma propre cuisine ?',
];

export const EXTRAIT_MAX_S = 10;
const AVANT_S = 0.4;
const APRES_S = 0.6;
/** Vitesse de lecture d’un sous-titre, en caractères par seconde. */
const LECTURE = 16;

/** Tous les passages d’une scène qui tiennent en dix secondes : deux à quatre répliques qui se suivent. */
export function passages(scene: Scene): Scene[] {
  const out: Scene[] = [];
  for (let i = 0; i < scene.repliques.length; i++) {
    for (let n = 2; n <= 4 && i + n <= scene.repliques.length; n++) {
      const repliques = scene.repliques.slice(i, i + n);
      const debut = Math.max(i > 0 ? scene.repliques[i - 1]![2] : scene.debut, repliques[0]![1] - AVANT_S);
      const suivante = scene.repliques[i + n];
      const fin = Math.min(suivante ? suivante[1] : scene.fin, repliques[n - 1]![2] + APRES_S);
      if (fin - debut <= EXTRAIT_MAX_S) out.push({ ...scene, debut, fin, repliques });
    }
  }
  return out;
}

/** Un passage au hasard, de préférence avec une réplique avant et une après celle qui manque. */
export function couper(scene: Scene, random: () => number): Scene | null {
  const tous = passages(scene);
  const longueur = [3, 4, 2].find((n) => tous.some((x) => x.repliques.length === n));
  const choix = tous.filter((x) => x.repliques.length === longueur);
  return choix[Math.floor(random() * choix.length)] ?? null;
}

/** La réplique à inventer : jamais la première, qui plante le décor. Parmi les autres, la plus longue à l’écran. */
export function trouDe(scene: Scene): number {
  let trou = 1;
  scene.repliques.forEach((r, i) => {
    const t = scene.repliques[trou]!;
    if (i > 0 && r[2] - r[1] > t[2] - t[1]) trou = i;
  });
  return trou;
}

/** Remplit toutes les répliques sauf celle à inventer, laissée vide. */
export function dialogue(scene: Scene, trou: number, dits: ReadonlySet<string>, random: () => number): string[] {
  const pris = new Set(dits);
  return scene.repliques.map(([, debut, fin], i) => {
    if (i === trou) return '';
    const banque = i > trou ? CHUTES : i === trou - 1 ? QUESTIONS : OUVERTURES;
    const lisibles = banque.filter((t) => t.length <= (fin - debut) * LECTURE + 8);
    const possibles = lisibles.length > 0 ? lisibles : [...banque].sort((a, b) => a.length - b.length).slice(0, 4);
    const neuves = possibles.filter((t) => !pris.has(t));
    const choix = neuves.length > 0 ? neuves : possibles;
    const texte = choix[Math.floor(random() * choix.length)]!;
    pris.add(texte);
    return texte;
  });
}
