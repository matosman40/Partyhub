/**
 * Scènes à doubler : passages de films du domaine public, lus directement sur Wikimedia Commons par la TV.
 * Les minutages viennent des sous-titres anglais de Commons. Les répliques françaises sont écrites pour PartyHub :
 * elles ne traduisent pas le film.
 */

import type { FilmId } from './films.js';

export type Role = 'A' | 'B' | 'C' | 'D';
export const ROLES: readonly Role[] = ['A', 'B', 'C', 'D'];

/** Une réplique : qui parle, de quand à quand (en secondes depuis le début du film), et le texte soufflé. */
export type Replique = readonly [role: Role, debut: number, fin: number, texte: string];

export interface Scene {
  id: string;
  film: FilmId;
  titre: string;
  /** Deux à quatre personnages : A, puis B, et C et D s’il y en a. */
  roles: Readonly<Partial<Record<Role, string>>>;
  debut: number;
  fin: number;
  repliques: readonly Replique[];
  /** Vrai : pas de texte écrit pour cette scène, il vient de la banque de répliques. */
  muette?: boolean;
}

export function rolesDe(s: Scene): Role[] {
  return ROLES.filter((r) => s.roles[r] !== undefined);
}

export const SCENES: readonly Scene[] = [
  {
    id: 'veuve',
    film: 'boutique',
    titre: 'La veuve et le fleuriste',
    roles: { A: 'Le fleuriste', B: 'La veuve' },
    debut: 121,
    fin: 140,
    repliques: [
      ['A', 122.1, 124.8, 'Encore vous ? C’est le combientième ?'],
      ['B', 124.8, 131.2, 'Le cinquième mari. Celui-là, je n’y suis pour rien, il a glissé tout seul.'],
      ['A', 131.3, 132.7, 'Sur quoi ?'],
      ['B', 132.9, 134.9, 'Sur une pelle. Dans la nuque.'],
      ['A', 134.9, 139.1, 'Toutes mes condoléances. J’ouvre une carte de fidélité ?'],
    ],
  },
  {
    id: 'telephone',
    film: 'boutique',
    titre: 'La commande par téléphone',
    roles: { A: 'Le dentiste', B: 'Le fleuriste' },
    debut: 193,
    fin: 217.5,
    repliques: [
      ['B', 193.9, 199.4, 'Allô, ici Fleurs et Regrets, on enterre avec le sourire !'],
      ['A', 199.6, 204, 'J’ai raté une anesthésie. Il me faut une couronne, vite.'],
      ['B', 204.4, 207, 'Une couronne dentaire ou mortuaire ?'],
      ['A', 207.1, 211.3, 'Ça dépend s’il se réveille. Mettez les deux.'],
      ['B', 213.6, 216.3, 'Je note : « À Gérard, sans rancune. »'],
    ],
  },
  {
    id: 'oeillets',
    film: 'boutique',
    titre: 'Le client a faim',
    roles: { A: 'Le client', B: 'Le fleuriste' },
    debut: 333,
    fin: 361,
    repliques: [
      ['B', 334.1, 335.5, 'C’est pour offrir ?'],
      ['A', 335.5, 337.2, 'Non, c’est pour manger.'],
      ['B', 342, 343.2, 'Ah bon.'],
      ['B', 346, 347.6, 'Et ça se digère ?'],
      ['B', 348.5, 349.6, 'C’est bon ?'],
      ['A', 349.6, 350.7, 'Ça manque de sel.'],
      ['B', 350.7, 352.5, 'J’ai aussi des chrysanthèmes.'],
      ['A', 352.5, 360.5, 'Jamais le soir. Et puis depuis que ma femme cuisine, honnêtement, je préfère brouter.'],
    ],
  },
  {
    id: 'vire',
    film: 'boutique',
    titre: 'L’entretien annuel',
    roles: { A: 'Le patron', B: 'L’employé' },
    debut: 371.5,
    fin: 390,
    repliques: [
      [
        'A',
        372.5,
        383.3,
        'Regardez-moi cette tête ! Dix ans de maison, et il confond toujours l’arrosoir et la machine à café !',
      ],
      ['B', 383.7, 384.8, 'Et ma prime ?'],
      ['A', 384.8, 389.5, 'Ta prime, c’est que je n’appelle pas la police !'],
    ],
  },
  {
    id: 'maman',
    film: 'boutique',
    titre: 'Maman est au plus mal',
    roles: { A: 'La mère', B: 'Le fils' },
    debut: 525.5,
    fin: 551,
    repliques: [
      ['A', 526.8, 528.4, 'C’est toi, ma déception ?'],
      ['B', 528.4, 529.8, 'Oui, maman.'],
      ['A', 530, 531.4, 'Viens voir ma verrue.'],
      ['B', 532.9, 535, 'Encore ? Je l’ai vue à midi.'],
      ['A', 536.3, 542.9, 'Tu n’étais même pas prévu, tu sais. On voulait un chien. Un petit chien propre.'],
      ['B', 542.9, 544.1, 'Je sais, maman.'],
      ['A', 544.1, 547.1, 'Lui au moins, il m’aurait léché la main.'],
      ['B', 547.9, 550.5, 'Bon. Je préviens la maison de retraite ?'],
    ],
  },
  {
    id: 'plante',
    film: 'boutique',
    titre: 'La plante parle',
    roles: { A: 'Le garçon', B: 'La plante' },
    debut: 1277,
    fin: 1305.5,
    repliques: [
      ['A', 1278.3, 1282, 'Qui a dit ça ? C’est encore la voisine ?'],
      ['B', 1282, 1284.8, 'Non, c’est ton foie.'],
      ['A', 1286.3, 1291.8, 'Oh là là. J’ai dit deux verres. Deux ! Maintenant je parle à un légume.'],
      ['A', 1292.3, 1293, 'Et donc ?'],
      ['B', 1293, 1294, 'Un apéro.'],
      [
        'A',
        1294.8,
        1302.6,
        'Écoute, moi j’ai déjà donné mon sang, mes économies et mes plus belles années. À qui le tour ?',
      ],
      ['B', 1303.2, 1305, 'Ta belle-mère est là ?'],
    ],
  },
  {
    id: 'faim',
    film: 'boutique',
    titre: 'La plante a un petit creux',
    roles: { A: 'Le garçon', B: 'La plante' },
    debut: 1521.5,
    fin: 1548.5,
    repliques: [
      ['B', 1522.3, 1523.6, 'J’ai la dalle !'],
      ['A', 1524, 1527, 'Tu as déjà mangé le facteur et le chat.'],
      ['B', 1527, 1528.7, 'C’était l’entrée !'],
      [
        'A',
        1528.7,
        1540.2,
        'Tu te rends compte de ce que tu demandes ? J’avais des principes, moi. J’étais végétarien. J’avais des amis, avant que tu les goûtes.',
      ],
      ['B', 1540.4, 1542.4, 'Il sent bon, ton sac…'],
      ['A', 1542.5, 1545.7, 'Non ! Pas tonton Michel ! On le garde pour Noël !'],
      ['B', 1545.7, 1547.8, 'Juste une cuisse.'],
    ],
  },
  {
    id: 'addition',
    film: 'boutique',
    titre: 'L’addition',
    roles: { A: 'La serveuse', B: 'Le client' },
    debut: 1605.5,
    fin: 1631,
    repliques: [
      ['A', 1606.5, 1607.8, 'Vous payez comment ?'],
      ['A', 1611.5, 1613.3, 'En larmes ? Encore ?'],
      ['B', 1613.4, 1618, 'Madame, j’ai oublié mon portefeuille chez mon ex-femme.'],
      ['A', 1618.5, 1621.9, 'Ça tombe bien, c’est elle qui fait la plonge.'],
      ['B', 1622.1, 1630.1, 'Dans ce cas, je vous laisse ma montre, mon rein gauche, et je sors par les toilettes.'],
    ],
  },
  {
    id: 'croque-mort',
    film: 'boutique',
    titre: 'Un patient motivé',
    roles: { A: 'Le patient', B: 'Le faux dentiste' },
    debut: 2116,
    fin: 2142,
    repliques: [
      ['A', 2117.2, 2119.2, 'Bonjour. J’ai très mal.'],
      ['B', 2119.4, 2120.9, 'Où ça ?'],
      ['A', 2121.2, 2129.5, 'Partout. Ma mère m’a mal aimé, mon chien m’a quitté, et j’ai une carie.'],
      ['B', 2129.6, 2131.5, 'Vous avez une mutuelle ?'],
      [
        'A',
        2131.8,
        2141.1,
        'Non, mais je suis croque-mort. Je peux vous faire un prix de groupe pour vos prochains patients.',
      ],
    ],
  },
  {
    id: 'fauteuil',
    film: 'boutique',
    titre: 'Chez le dentiste, le bonheur',
    roles: { A: 'Le patient', B: 'Le faux dentiste' },
    debut: 2217,
    fin: 2243,
    repliques: [
      ['A', 2217.9, 2223.9, 'Il y en a qui vont au spa. Moi, mon truc, c’est la roulette.'],
      ['A', 2224.5, 2232.9, 'Le bruit… l’odeur de brûlé… et puis votre main qui tremble, ça m’émeut beaucoup.'],
      ['A', 2233.1, 2237, 'Ma femme dit que je suis bizarre. Je l’ai mordue.'],
      ['B', 2237, 2238.2, 'Ouvrez grand.'],
      ['A', 2239, 2242, 'Sans anesthésie ! C’est mon anniversaire.'],
    ],
  },
  {
    id: 'roulette',
    film: 'boutique',
    titre: 'La roulette',
    roles: { A: 'Le patient', B: 'Le faux dentiste' },
    debut: 2242.3,
    fin: 2267.5,
    repliques: [
      ['B', 2243.3, 2245.6, 'Je vous préviens, j’ai appris hier.'],
      ['A', 2245.7, 2247.8, 'Oh oui, un débutant !'],
      ['A', 2249.2, 2252.5, 'Aaah ! Plus à gauche !'],
      ['A', 2254.1, 2258.6, 'Aïe ! C’est l’œil, ça ! Ne vous arrêtez pas !'],
      ['B', 2259, 2262.7, 'Voilà. J’ai fait un trou. C’est le sinus, je crois.'],
      ['A', 2262.7, 2264.7, 'Je peux garder les morceaux ?'],
      ['B', 2265, 2267.2, 'Il en reste assez pour un collier.'],
    ],
  },
  {
    id: 'inspecteurs',
    film: 'boutique',
    titre: 'Deux inspecteurs sensibles',
    roles: { A: 'L’inspecteur assis', B: 'L’inspecteur debout' },
    debut: 2383.5,
    fin: 2399.5,
    repliques: [
      ['A', 2386.3, 2389.4, 'Alors, ta femme ? Toujours au congélateur ?'],
      ['B', 2389.5, 2390.3, 'Elle va bien.'],
      ['A', 2390.3, 2392, 'Et les gosses ?'],
      ['B', 2392, 2393.1, 'J’en ai vendu un.'],
      ['A', 2393.2, 2394.9, 'Un bon prix, au moins ?'],
      ['B', 2395, 2396.4, 'Contre un barbecue.'],
      ['A', 2396.4, 2397.6, 'Belle affaire.'],
      ['B', 2397.7, 2398.8, 'Il fuit un peu.'],
    ],
  },
  {
    id: 'bisou',
    film: 'boutique',
    titre: 'Le premier baiser',
    roles: { A: 'Le garçon', B: 'La fille' },
    debut: 2482.5,
    fin: 2503.5,
    repliques: [
      ['A', 2483.6, 2485.6, 'Vous m’avez embrassé la narine.'],
      ['B', 2486.1, 2487.7, 'J’ai visé la bouche.'],
      ['A', 2488.3, 2490.6, 'Vous avez mangé du hareng ?'],
      ['B', 2491, 2492.2, 'Ce matin, oui.'],
      ['A', 2492.5, 2494.2, 'J’adore. Comme ma mère.'],
      ['B', 2494.5, 2495.8, 'Pardon ?'],
      ['A', 2496, 2498.3, 'Non, rien. On se marie quand ?'],
      ['B', 2498.3, 2499.2, 'Jamais.'],
      ['A', 2499.2, 2500.9, 'Même pour les impôts ?'],
      ['B', 2501.1, 2502.4, 'Bon. Pour les impôts.'],
    ],
  },
  {
    id: 'soupe',
    film: 'boutique',
    titre: 'La soupe de belle-maman',
    roles: { A: 'La belle-mère', B: 'L’invitée' },
    debut: 2935.8,
    fin: 2951.5,
    repliques: [
      ['A', 2937.2, 2938.5, 'Goûtez-moi ça.'],
      ['B', 2939.2, 2940.6, 'Ça sent la piscine.'],
      ['A', 2940.7, 2942, 'C’est normal.'],
      ['B', 2943, 2944.8, 'Ça flotte. C’est un orteil ?'],
      ['A', 2945, 2950.4, 'C’est celui de l’ex. Elle non plus n’aimait pas ma cuisine.'],
    ],
  },
  {
    id: 'negociation',
    film: 'boutique',
    titre: 'Négocier avec un légume',
    roles: { A: 'Le fleuriste', B: 'La plante' },
    debut: 3011.5,
    fin: 3037.8,
    repliques: [
      ['A', 3012.8, 3019.5, 'Écoute-moi bien, gros cornichon : ce soir, tu fais régime !'],
      ['B', 3019.6, 3021.2, 'J’ai faim, papy.'],
      ['A', 3021.3, 3026.4, 'Tu as mangé trois clients ! Et aucun n’avait payé !'],
      ['A', 3027.2, 3034.5, 'Moi aussi j’ai faim, et pourtant est-ce que je mange les gens ? Pas en semaine !'],
      ['B', 3035, 3036.9, 'Tourne-toi, pour voir.'],
    ],
  },
  {
    id: 'mariage',
    film: 'boutique',
    titre: 'La demande en mariage',
    roles: { A: 'La mère', B: 'La fiancée' },
    debut: 3057.8,
    fin: 3079,
    repliques: [
      ['A', 3058.8, 3061.8, 'Vous savez qu’il fait encore pipi au lit ?'],
      ['B', 3062.2, 3064, 'Moi aussi. On sera deux.'],
      ['A', 3064.1, 3065.6, 'Vous avez de l’argent ?'],
      ['B', 3066.3, 3067.9, 'Des dettes, surtout.'],
      ['A', 3067.9, 3068.8, 'Combien ?'],
      ['B', 3068.9, 3070, 'Toutes.'],
      [
        'A',
        3070.1,
        3077.8,
        'Alors c’est non. Il me doit encore neuf mois de loyer, et je ne parle pas de l’appartement.',
      ],
    ],
  },
  {
    id: 'braquage',
    film: 'boutique',
    titre: 'Le braquage',
    roles: { A: 'Le voleur', B: 'Le fleuriste' },
    debut: 3123,
    fin: 3148,
    repliques: [
      ['A', 3124.2, 3126.4, 'Sors de là, j’ai un pistolet !'],
      ['B', 3126.8, 3131.3, 'Ne tirez pas ! Je suis vieux, mou, et sans valeur nutritive !'],
      ['A', 3132.5, 3134.3, 'Viens dans la lumière.'],
      ['A', 3135.7, 3136.8, 'Oh, c’est moche.'],
      ['B', 3136.9, 3142.8, 'Je sais. Prenez la caisse, prenez les fleurs, prenez ma belle-sœur !'],
      ['A', 3143.2, 3146.9, 'Du calme. Je veux juste dix roses, c’est ma Saint-Valentin.'],
    ],
  },
  {
    id: 'voiture',
    film: 'morts',
    titre: 'Trois heures de route',
    roles: { A: 'Le frère', B: 'La sœur' },
    debut: 138.5,
    fin: 164.5,
    repliques: [
      ['A', 139.5, 142.7, 'Trois heures de route pour un trou dans l’herbe.'],
      ['B', 142.8, 144.1, 'C’est papa, le trou.'],
      [
        'A',
        144.2,
        152.9,
        'Il ne nous a jamais rendu visite, lui. Même vivant. Et j’ai raté la rediffusion du loto pour ça.',
      ],
      ['B', 153, 155.7, 'Tu as pensé aux fleurs, au moins ?'],
      [
        'A',
        155.8,
        163.4,
        'J’ai pris celles du voisin de tombe, la dernière fois. Il n’a rien dit. Très correct, comme monsieur.',
      ],
    ],
  },
  {
    id: 'bonbons',
    film: 'morts',
    titre: 'Le dernier bonbon',
    roles: { A: 'Le frère', B: 'La sœur' },
    debut: 167,
    fin: 191.5,
    repliques: [
      ['A', 168, 170, 'Il reste des chips ?'],
      ['B', 170.4, 171.9, 'Tu les as finies.'],
      ['A', 172.2, 177.2, 'Regarde cette couronne : « À notre père adoré. » Qui a écrit ce mensonge ?'],
      ['B', 177.3, 179, 'C’est toi, Kévin.'],
      [
        'A',
        179.1,
        188.5,
        'J’avais bu. Il m’a légué une dette de jeu et une calvitie, et il faudrait en plus que je me gare ?',
      ],
      ['B', 188.6, 190.6, 'Descends. Il nous attend.'],
    ],
  },
  {
    id: 'couronne',
    film: 'morts',
    titre: 'Le bon plan funéraire',
    roles: { A: 'Le frère', B: 'La sœur' },
    debut: 268.5,
    fin: 293,
    repliques: [
      [
        'A',
        269.7,
        280.6,
        'Tu sais combien ça coûte, une couronne ? Le prix d’un aspirateur. Et l’aspirateur, au moins, il sert.',
      ],
      ['B', 280.8, 283.4, 'On ne met pas un aspirateur sur une tombe.'],
      ['A', 284, 288.3, 'Sans fil, si. Ça ferait moderne.'],
      ['A', 289, 291.7, 'Et maman pourrait l’emprunter.'],
    ],
  },
  {
    id: 'cimetiere',
    film: 'morts',
    titre: 'Ils viennent te chercher',
    roles: { A: 'Le frère', B: 'La sœur' },
    debut: 369.5,
    fin: 393,
    repliques: [
      ['A', 370.8, 374.1, 'Ils viennent pour toi… les huissiers…'],
      ['B', 374.4, 377, 'Arrête ! J’ai tout payé !'],
      ['A', 377.1, 379.4, 'Ils veulent la télé…'],
      ['B', 380.1, 382.4, 'Pas la télé ! Prends maman !'],
      ['A', 382.7, 384.4, 'Ils l’ont déjà refusée…'],
      ['A', 384.9, 387.6, 'Tiens, regarde, en voilà un !'],
      ['B', 388.4, 389.4, 'Il boite.'],
      ['A', 389.4, 391.4, 'C’est un stagiaire. Je me sauve !'],
    ],
  },
  {
    id: 'cave',
    film: 'morts',
    titre: 'Vous étiez où ?',
    roles: { A: 'Celui qui a tout fait', B: 'Celui de la cave' },
    debut: 2472.8,
    fin: 2490.5,
    repliques: [
      ['A', 2474, 2477, 'Une heure que je fais la vaisselle ! Vous étiez où ?'],
      ['B', 2477.1, 2478.5, 'À la cave. Avec le vin.'],
      ['A', 2478.5, 2480.9, 'Et vous n’avez pas entendu les assiettes ?'],
      ['B', 2480.9, 2484.9, 'Si. On s’est dit : tiens, il s’énerve. On a repris un verre.'],
      ['A', 2485.1, 2489.4, 'Vous êtes invités jusqu’à quelle heure, exactement ?'],
    ],
  },
  {
    id: 'chacun-chez-soi',
    film: 'morts',
    titre: 'Chacun chez soi',
    roles: { A: 'Le beau-frère', B: 'Le maître de maison' },
    debut: 2805.5,
    fin: 2831,
    repliques: [
      ['A', 2806.6, 2812.3, 'Tu as invité ta mère ? Elle va passer par la fenêtre, comme l’an dernier !'],
      ['B', 2812.5, 2814.5, 'Alors va dormir à la cave !'],
      ['A', 2817.3, 2818.5, 'Je prends la bûche.'],
      [
        'B',
        2818.6,
        2829.9,
        'Touche pas à la bûche ! Ici tout est à moi : la bûche, le canapé, la télécommande ! Toi, tu as les conserves. Descends !',
      ],
    ],
  },
  {
    id: 'raison',
    film: 'morts',
    titre: 'Avoir toujours raison',
    roles: { A: 'Le mari', B: 'La femme' },
    debut: 3012.3,
    fin: 3030.5,
    repliques: [
      ['A', 3013.3, 3016, 'Ta sœur ne passera pas le réveillon.'],
      ['A', 3017.3, 3022.8, 'Pas après ce qu’elle a dit de ma moustache. J’avais raison, et tu le sais.'],
      ['B', 3023.2, 3024.6, 'Tu n’as pas de moustache.'],
      ['A', 3024.6, 3025.4, 'Quoi ?'],
      ['B', 3025.9, 3027.6, 'C’est du chocolat, Bernard.'],
      ['A', 3027.6, 3029.4, 'Depuis combien de temps ?'],
    ],
  },
  {
    id: 'radio',
    film: 'morts',
    titre: 'Il y a une radio ?',
    roles: { A: 'La femme', B: 'Le mari' },
    debut: 3032,
    fin: 3056.5,
    repliques: [
      ['A', 3033, 3036, 'Tu avais dit : un petit week-end romantique.'],
      ['B', 3037, 3044, 'C’est romantique, une cave. Il fait sombre, c’est humide, et personne n’entend crier.'],
      ['A', 3044.1, 3045, 'Et l’hôtel ?'],
      ['B', 3046, 3047.8, 'Trop cher. Il y avait des draps.'],
      ['A', 3047.9, 3050.8, 'J’ai quitté Jean-Pierre ! Et son jacuzzi !'],
      ['B', 3050.9, 3052.2, 'Il avait des mycoses.'],
      ['A', 3052.2, 3053.1, 'Chauffées !'],
      ['B', 3053.1, 3055.4, 'Bon. Je te mets un seau d’eau tiède ?'],
    ],
  },
];

/** Façon de jouer imposée aux comédiens. Certaines appellent leur propre musique : voir FOND_DU_STYLE. */
export const STYLES: readonly string[] = [
  'Comme un GPS qui vient de divorcer',
  'En chuchotant, comme dans un documentaire animalier',
  'Avec un accent du Sud-Ouest à couper au couteau',
  'Comme des enfants de cinq ans qui boudent',
  'Comme si vous vendiez une assurance obsèques',
  'En pleurant de plus en plus',
  'Comme un commentaire de match de foot',
  'Avec la bouche pleine',
  'Comme une chanson triste, sans vraiment chanter',
  'Très, très amoureux',
  'Comme des robots en fin de batterie',
  'Avec la voix de votre belle-mère',
  'Comme un discours politique',
  'Vous avez deux grammes, et vous le cachez mal',
  'Comme une pub pour un parfum',
  'En ayant terriblement envie de faire pipi',
  'Comme un répondeur téléphonique',
  'Façon messe de minuit',
  'Comme si vous lisiez le texte pour la première fois',
  'Avec un faux accent anglais',
  'Comme une dispute dans une voiture sans climatisation',
  'Comme un méchant de dessin animé',
  'Comme dans un film érotique de 1975, moustache comprise',
  'Façon téléphone rose, en toute fin de service',
  'Comme des amants cachés dans un placard',
  'Avec des soupirs très, très exagérés',
];

export function dureeMs(s: Scene): number {
  return Math.round((s.fin - s.debut) * 1000);
}

/** Un film coquin sans son slow n’en est pas un. */
export const FOND_DU_STYLE: Readonly<Record<string, string>> = {
  'Comme dans un film érotique de 1975, moustache comprise': 'slow',
  'Façon téléphone rose, en toute fin de service': 'slow',
  'Avec des soupirs très, très exagérés': 'slow',
  'Comme des amants cachés dans un placard': 'suspense',
  'Très, très amoureux': 'melo',
  'Façon messe de minuit': 'orgue',
};
