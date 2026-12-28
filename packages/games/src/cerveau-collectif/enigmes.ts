import { shuffle } from '../common/engine.js';

/**
 * Énigmes du cerveau collectif : une solution, et des indices dont chacun ne reçoit qu’une part. Il y en a toujours
 * assez pour que tout le monde en ait un.
 */
export interface Enigme {
  genre: 'portrait' | 'proverbe' | 'code' | 'coupable';
  titre: string;
  consigne: string;
  /** Ce que tout le monde voit sur la TV. */
  commun: string[];
  indices: string[];
  solution: string;
  /** Réponses à choisir ; vide : on tape la réponse. */
  choix: string[];
}

/** Solution, puis indices du plus vague au plus clair. */
const PORTRAITS = `La tour Eiffel|Elle a plus de cent ans|Elle devait être démontée|Elle grandit un peu en été|On la repeint régulièrement|Elle brille la nuit|Elle est en métal|Elle porte le nom d’un homme|On y vend des porte-clés
Un frigo|Il ronronne|Il a une lumière qu’on ne voit jamais s’éteindre|On l’ouvre sans savoir pourquoi|Il porte des aimants|Il est souvent blanc|Il déteste qu’on laisse la porte ouverte|On y retrouve des choses mortes|Il garde le froid
Le Père Noël|Il travaille un seul jour par an|Il entre chez les gens sans permission|Il a un gros ventre|Il boit le lait des autres|Il voyage en équipe|Il connaît toutes les adresses|Il est habillé en rouge|Il a une barbe blanche
Un cercueil|On n’en achète qu’un|Celui qui l’utilise ne le voit pas|Il est souvent en bois|Il a des poignées|Il faut plusieurs personnes pour le porter|On ne l’essaie pas avant|Il finit sous terre|Les vampires y dorment
La Joconde|Elle est très célèbre|On la prend en photo sans arrêt|Elle a été volée en 1911|Elle vit derrière une vitre|Elle est plus petite qu’on ne croit|Elle n’a presque pas de sourcils|Elle sourit à peine|Elle habite au Louvre
Un parapluie|On l’oublie partout|Il se retourne|Il porte malheur à l’intérieur|Il a des baleines mais pas de mer|Il peut être télescopique|Il sert à Cherbourg|On le secoue avant d’entrer|Il aime le mauvais temps
La lune|Des gens y ont marché|Elle agit sur la mer|Elle change de forme|Les loups lui parlent|On peut la décrocher par amour|Elle a une face cachée|Elle est parfois pleine|On la voit la nuit
Un réveil|Tout le monde le déteste|Il fait toujours la même chose|On le frappe|Il a parfois deux cloches|Il donne neuf minutes de plus|Il est inutile le dimanche|Il sonne|Il vit sur la table de nuit
Un escargot|Il est très lent|Il bave|Il est à la fois mâle et femelle|Il adore la pluie|Il peut dormir trois ans|Les Français le mangent|Il a des cornes|Il porte sa maison
Un dentiste|Il pose des questions auxquelles on ne peut pas répondre|Il travaille assis|Il porte un masque|Il a une lampe au-dessus de la tête|Il voit ce que vous avez mangé|Il aime les fraises, mais pas les fruits|Il fait peur|Il s’occupe de la bouche
Une raclette|C’est convivial|L’appartement s’en souvient trois jours|Il y a toujours trop de pommes de terre|On se bat pour une place|Il faut une prise électrique|C’est un repas d’hiver|Ça fond|Ça se mange avec des cornichons
Un ascenseur|On y regarde ses pieds|On n’y pète pas|Il a souvent un miroir|Il a une charge maximale|Il peut tomber en panne|On y appuie plusieurs fois pour rien|Il a des boutons|Il monte et il descend
Le chewing-gum|On ne l’avale pas|Il perd vite son goût|Il est interdit à Singapour|On le retrouve sous les tables|Il colle aux chaussures|Il fait des bulles|Les profs le détestent|On le mâche
Un notaire|On le voit rarement par plaisir|Il porte souvent une cravate|Il lit à voix haute|Il fait signer partout|Il connaît les secrets des familles|Il aime les maisons|Il est là quand quelqu’un meurt|Il s’occupe des testaments
Une machine à laver|Elle danse|Elle a un hublot|Elle mange des chaussettes|Elle a horreur du calcaire|Elle fait plus de mille tours|Elle peut tout faire rétrécir|Elle a besoin d’eau|Elle rend propre
Napoléon|Il est mort sur une île|Il portait un drôle de chapeau|Il cachait sa main|Il a fait le Code civil|Il a épousé une Joséphine|Il est né en Corse|Il a perdu à Waterloo|Il s’est couronné lui-même
Un moustique|Seule la femelle embête|Il est très léger|Il adore l’eau qui stagne|Il vous trouve dans le noir|Il chante à l’oreille|C’est l’animal qui tue le plus d’humains|Il pique|Il sort l’été
Un karaoké|C’est venu du Japon|L’alcool aide|Le voisin n’aime pas|On y massacre Céline Dion|Il y a toujours quelqu’un qui se croit doué|Il faut un écran|Il faut un micro|On lit les paroles
Une cravate|Elle ne sert à rien|On l’offre à la fête des pères|Elle trempe dans la soupe|Elle serre le cou|Elle finit sur la tête en fin de mariage|Elle a un nœud|Elle va avec un costume|Elle est souvent en soie
Un bébé|Il ne parle pas|Il dort beaucoup, mais pas la nuit|Il coûte très cher|Il ne tient pas sa tête|Tout le monde dit qu’il est beau|Il vomit sur les épaules|Il met du neuf mois à arriver|Il porte des couches`;
const PROVERBES = `Il ne faut pas vendre la peau de l’ours avant de l’avoir tué
Quand le chat n’est pas là les souris dansent
Mieux vaut tard que jamais
On ne fait pas d’omelette sans casser des œufs
L’habit ne fait pas le moine
Tant va la cruche à l’eau qu’à la fin elle se casse
Qui vole un œuf vole un bœuf
Les chiens ne font pas des chats
Il n’y a que la vérité qui blesse
Chacun voit midi à sa porte
À cheval donné on ne regarde pas les dents
Qui a bu boira
Un tiens vaut mieux que deux tu l’auras
Il ne faut pas mettre la charrue avant les bœufs
Après la pluie vient le beau temps
Les cordonniers sont toujours les plus mal chaussés
Il faut tourner sept fois sa langue dans sa bouche avant de parler
La nuit tous les chats sont gris
Pierre qui roule n’amasse pas mousse
On n’est jamais si bien servi que par soi-même`.split('\n');

const pris = <T>(liste: readonly T[], random: () => number): T => liste[Math.floor(random() * liste.length)]!;

export const portraits = PORTRAITS.split('\n').map((l) => {
  const [solution, ...indices] = l.split('|') as [string, ...string[]];
  return { solution, indices };
});
export const proverbes = PROVERBES;

function portrait(n: number, random: () => number, evite: readonly string[]): Enigme {
  const p = pris(
    portraits.filter((x) => !evite.includes(x.solution)),
    random,
  );
  return {
    genre: 'portrait',
    titre: 'Qui ou quoi ?',
    consigne: 'Chacun connaît une partie du portrait. De quoi parle-t-on ?',
    commun: [],
    indices: shuffle(p.indices, random).slice(0, Math.max(n, Math.min(8, n * 2))),
    solution: p.solution,
    choix: [],
  };
}

function proverbe(n: number, random: () => number, evite: readonly string[]): Enigme {
  const p = pris(
    proverbes.filter((x) => !evite.includes(x) && x.split(' ').length >= Math.min(8, n)),
    random,
  );
  const mots = p.split(' ');
  // Des morceaux de un à trois mots, au moins un par joueur.
  const taille = Math.max(1, Math.min(3, Math.floor(mots.length / n)));
  const indices: string[] = [];
  for (let i = 0; i < mots.length; i += taille) indices.push(`« ${mots.slice(i, i + taille).join(' ')} »`);
  return {
    genre: 'proverbe',
    titre: 'Le proverbe en miettes',
    consigne: 'Chacun a des morceaux du proverbe. Remettez-le dans l’ordre.',
    commun: [`${mots.length} mots`],
    indices: shuffle(indices, random),
    solution: p,
    choix: [],
  };
}

const RANGS = ['premier', 'deuxième', 'troisième', 'quatrième'];

function code(n: number, random: () => number): Enigme {
  const c = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random).slice(0, 4) as [number, number, number, number];
  const [a, b, d, e] = c;
  // Quatre indices suffisent à eux seuls ; les autres confirment.
  const surs = [
    `Le ${RANGS[0]} chiffre plus le ${RANGS[1]} font ${a + b}`,
    `Le ${RANGS[0]} chiffre moins le ${RANGS[1]} fait ${a - b}`.replace('-', '−'),
    `Le ${RANGS[2]} chiffre est ${d}`,
    `La somme des quatre chiffres est ${a + b + d + e}`,
  ];
  const absents = shuffle(
    [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((x) => !c.includes(x)),
    random,
  );
  const autres = shuffle(
    [
      `Le ${RANGS[3]} chiffre est ${e % 2 === 0 ? 'pair' : 'impair'}`,
      `Aucun chiffre n’est répété`,
      `Le plus grand chiffre est ${Math.max(...c)}`,
      `Il n’y a pas de ${absents[0]}`,
      `Il n’y a pas de ${absents[1]}`,
      `Le ${RANGS[0]} chiffre est ${a > e ? 'plus grand' : 'plus petit'} que le ${RANGS[3]}`,
    ],
    random,
  );
  return {
    genre: 'code',
    titre: 'Le coffre-fort',
    consigne: 'Quatre chiffres ouvrent le coffre. Chacun connaît une règle.',
    commun: ['? ? ? ?'],
    indices: shuffle([...surs, ...autres.slice(0, Math.max(0, n - 4))], random),
    solution: c.join(''),
    choix: [],
  };
}

const NOMS = ['Gérard', 'Monique', 'Tonton Robert', 'Mamie Jeannine', 'Kevin', 'Odile', 'Le stagiaire', 'Brigitte'];
const TRAITS: Array<[string, string, string]> = [
  ['un chapeau', 'Le coupable porte un chapeau', 'Le coupable n’a pas de chapeau'],
  ['des lunettes', 'Le coupable porte des lunettes', 'Le coupable n’a pas de lunettes'],
  ['une moustache', 'Le coupable a une moustache', 'Le coupable n’a pas de moustache'],
  ['un gros sac', 'Le coupable avait un gros sac', 'Le coupable n’avait pas de sac'],
  ['des bottes', 'Le coupable portait des bottes', 'Le coupable ne portait pas de bottes'],
];
const CRIMES = [
  'Qui a mangé la dernière part de bûche ?',
  'Qui a vomi dans le piano ?',
  'Qui a tué le hamster ?',
  'Qui a caché le dentier de Papy ?',
  'Qui a bouché les toilettes ?',
  'Qui a bu l’eau du poisson rouge ?',
];

function coupable(n: number, random: () => number): Enigme {
  const noms = shuffle(NOMS, random).slice(0, 8);
  // Huit combinaisons différentes de trois traits qui comptent, plus deux qui embrouillent.
  const utiles = shuffle([0, 1, 2, 3, 4], random);
  const codes = shuffle([0, 1, 2, 3, 4, 5, 6, 7], random);
  const suspects = noms.map((nom, i) => {
    const a = utiles.slice(0, 3).filter((_, k) => (codes[i]! >> k) & 1);
    const flou = utiles.slice(3).filter(() => random() < 0.5);
    return { nom, traits: [...a, ...flou].sort() };
  });
  const lui = suspects[Math.floor(random() * suspects.length)]!;
  const dit = (t: number) => (lui.traits.includes(t) ? TRAITS[t]![1] : TRAITS[t]![2]);
  const innocents = shuffle(
    suspects.filter((x) => x !== lui),
    random,
  );
  const indices = [
    ...utiles.map(dit),
    ...innocents.slice(0, Math.max(0, n - 5)).map((x) => `${x.nom} dormait : ce n’est pas ce suspect`),
  ];
  return {
    genre: 'coupable',
    titre: pris(CRIMES, random),
    consigne: 'Chacun a vu un détail. Trouvez le coupable parmi les huit suspects.',
    commun: suspects.map((x) => `${x.nom} : ${x.traits.map((t) => TRAITS[t]![0]).join(', ') || 'rien de spécial'}`),
    indices: shuffle(indices, random),
    solution: lui.nom,
    choix: noms,
  };
}

const SUITE_GENRES = [portrait, code, coupable, proverbe] as const;

export function fabriquer(numero: number, joueurs: number, random: () => number, evite: readonly string[]): Enigme {
  return SUITE_GENRES[(numero - 1) % SUITE_GENRES.length]!(joueurs, random, evite);
}

/** Donne les indices un par un, à tour de rôle : tout le monde en a, à un près. */
export function partager(indices: readonly string[], ids: readonly string[]): Record<string, string[]> {
  const parts: Record<string, string[]> = Object.fromEntries(ids.map((id) => [id, []]));
  indices.forEach((x, i) => parts[ids[i % ids.length]!]!.push(x));
  return parts;
}
