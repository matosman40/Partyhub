import type { Fond } from './films.js';
import { ROLES, rolesDe, type Replique, type Role, type Scene } from './scenes.js';

/**
 * Types de scène, choisis par le réalisateur. Seule la première réplique est écrite : elle plante le décor, et les
 * comédiens inventent le reste. Les idées servent au bouton « Souffler ».
 */
export interface Theme {
  label: string;
  /** Situation, affichée à la TV et sur les téléphones. */
  contexte: string;
  fond: Fond;
  amorces: readonly string[];
  idees: readonly string[];
  /** Parodie coquine : seulement des films joués par des adultes. */
  adultes?: true;
}

export const THEMES = {
  jt: {
    label: '📰 Journal télévisé',
    contexte: 'Le journal est en direct, et rien ne marche.',
    fond: 'suspense',
    amorces: [
      'Bonsoir.',
      'Édition spéciale.',
      'On me signale un drame.',
      'Bonsoir, l’heure est grave.',
      'Notre envoyé spécial est sur place. Alors ?',
      'Mesdames, messieurs, voici l’information du jour.',
    ],
    idees: [
      'Aucune idée, je viens d’arriver.',
      'C’est la panique, au rayon fromage.',
      'Le maire dément, mais il est en slip.',
      'On me dit que c’était un ballon.',
      'Je rends l’antenne, il revient.',
      'Trois blessés, dont un pigeon.',
      'La météo n’a rien vu venir.',
      'Le suspect court toujours. Lentement.',
      'Tout de suite, une page de publicité.',
      'Je ne lis plus le prompteur, j’improvise.',
    ],
  },
  emission: {
    label: '🎤 Émission de télé',
    contexte: 'Un plateau, un animateur, un invité, et une question à ne pas poser.',
    fond: 'cirque',
    amorces: [
      'Applaudissez !',
      'Vous êtes en direct !',
      'Notre invité a un secret.',
      'Bienvenue dans « Avouez tout » !',
      'Vous n’avez jamais osé le dire à la télévision.',
      'Ce soir, il va tout nous raconter. Installez-vous.',
    ],
    idees: [
      'Ma mère regarde, là ?',
      'On avait dit pas cette question.',
      'Oui. Avec les deux.',
      'Le public vote rouge.',
      'Je suis venu pour le buffet.',
      'Coupez-lui le micro.',
      'C’est mon jumeau, sur la vidéo.',
      'Il est derrière le rideau, votre ex.',
      'Et on se retrouve après la pub.',
      'Je pleure, mais c’est dans le contrat.',
    ],
  },
  pub: {
    label: '🧴 Publicité',
    contexte: 'Vendez un produit que personne ne devrait acheter.',
    fond: 'ascenseur',
    amorces: [
      'Marre des taches ?',
      'Moi, je l’utilise !',
      'Et là, tout a changé.',
      'Avant, j’avais honte de moi.',
      'Chérie, tu as encore pris la marque du pauvre ?',
      'Neuf dentistes sur dix le recommandent. Le dixième est mort.',
    ],
    idees: [
      'Et ça sert aussi de shampoing.',
      'Ça gratte, donc ça marche.',
      'Existe aussi en suppositoire.',
      'Ne pas avaler. Ou un peu.',
      'Ma femme est revenue. Hélas.',
      'Le deuxième est offert, le troisième est obligatoire.',
      'Testé sur mon beau-frère.',
      'Interdit dans douze pays.',
      'Offre valable jusqu’au procès.',
      'Parce que vous le valez à peine.',
    ],
  },
  interview: {
    label: '🎙️ Interview',
    contexte: 'Un journaliste interroge une vedette. De quoi ? C’est à vous de voir.',
    fond: 'espion',
    amorces: [
      'Racontez-nous.',
      'Alors, ce succès ?',
      'C’est vrai, ce qu’on dit ?',
      'Comment tout a commencé ?',
      'Vous êtes le meilleur dans votre domaine. Lequel, déjà ?',
      'On vous a vu sortir de là à quatre heures du matin.',
    ],
    idees: [
      'Je n’ai lu que la quatrième de couverture.',
      'C’était surtout pour l’argent.',
      'Question suivante.',
      'Mon avocat fait non de la tête.',
      'Au début, personne ne voulait me toucher.',
      'J’ai tout appris dans un parking.',
      'Je dois tout à mon coiffeur, et il le sait.',
      'La chèvre était payée. En foin.',
      'Je ne connais pas cet homme. Enfin, pas habillé.',
      'C’est un métier. Ou une maladie.',
    ],
  },
  coquin: {
    label: '🍑 Film porno (le scénario seulement)',
    contexte: 'Le plombier vient de sonner. On ne garde que les dialogues, et ils sont très mauvais.',
    fond: 'slow',
    adultes: true,
    amorces: [
      'Oh, un plombier.',
      'Il fait chaud, non ?',
      'Je n’ai pas de quoi payer.',
      'C’est ici, la fuite, madame ?',
      'Mon mari ne rentre qu’à dix-huit heures.',
      'Vous avez commandé une pizza avec supplément saucisse ?',
    ],
    idees: [
      'J’ai apporté ma grosse clé à molette.',
      'Je vais devoir démonter tout ça.',
      'Gardez vos chaussettes, il fait froid.',
      'Pardon, j’ai une crampe.',
      'C’est compris dans le forfait déplacement ?',
      'Je fais un devis, d’abord.',
      'Oh oui, parle-moi de la garantie décennale.',
      'Attention à mon dos.',
      'Et votre belle-mère, elle reste là ?',
      'On peut couper la musique ? Ça me déconcentre.',
    ],
  },
  sport: {
    label: '⚽ Défaite sportive',
    contexte: 'Quinze à zéro. Il faut bien l’expliquer.',
    fond: 'western',
    amorces: [
      'Quelle honte.',
      'Quinze à zéro !',
      'Une réaction, à chaud ?',
      'Vous avez marqué contre vous.',
      'Le gardien est resté aux toilettes, non ?',
      'Les supporters vous attendent sur le parking.',
    ],
    idees: [
      'Le ballon était trop rond.',
      'L’important, c’est les trois points de suture.',
      'On a bien dormi, surtout la défense.',
      'L’arbitre, c’est ma belle-mère.',
      'On prend les matchs les uns après les autres. Et on les perd.',
      'J’ai cru que c’était l’échauffement.',
      'On m’avait dit que c’était de la pétanque.',
      'Je dédie cette défaite à mon ex.',
      'Le vestiaire sent la fin.',
      'On a gagné le buffet, au moins.',
    ],
  },
  teleachat: {
    label: '📞 Téléachat',
    contexte: 'Il reste trois exemplaires, et personne n’appelle.',
    fond: 'ascenseur',
    amorces: [
      'Regardez-moi ça !',
      'Appelez maintenant !',
      'Et ce n’est pas tout !',
      'Il coupe, il hache, il console.',
      'Pierre, à quoi ça sert, exactement ?',
      'Vous pensiez avoir besoin de deux mains ? Erreur.',
    ],
    idees: [
      'Je m’en sers tous les soirs. Seul.',
      'Il est encore tiède.',
      'Ne le branchez jamais.',
      'Payable en dix-sept fois, avec un rein.',
      'Ma femme préfère celui-là à moi.',
      'Ça vibre, c’est normal.',
      'J’ai perdu un doigt, mais quel tranchant !',
      'Une dame appelle… Ah non, elle porte plainte.',
      'Lavable, mais pas récupérable.',
      'Et avec ça, je vous mets l’éponge.',
    ],
  },
  polar: {
    label: '🔎 Interrogatoire de police',
    contexte: 'Un corps, une lampe dans les yeux, et un alibi qui sent la raclette.',
    fond: 'suspense',
    amorces: [
      'Avouez.',
      'Où étiez-vous ?',
      'On a retrouvé vos dents.',
      'C’est votre slip, sur la photo ?',
      'Vous étiez où, mardi soir, avec la pelle ?',
      'Le voisin a tout vu, et il a tout filmé.',
    ],
    idees: [
      'Je faisais une raclette. Seul.',
      'Il était déjà mort quand je l’ai tué.',
      'C’est du ketchup. Maison.',
      'Je veux parler à ma mère.',
      'La pelle, c’est pour les tulipes.',
      'Vous auriez fait pareil, si vous l’aviez connu.',
      'J’ai un alibi, mais il est marié.',
      'C’est le chien qui conduisait.',
      'Je peux garder les menottes ?',
      'Bon, d’accord. Mais une seule fois.',
    ],
  },
  rupture: {
    label: '💔 Rupture',
    contexte: 'C’est fini entre vous. Il ne reste qu’à savoir pourquoi.',
    fond: 'melo',
    amorces: [
      'C’est fini.',
      'Je te quitte.',
      'Il y a quelqu’un d’autre.',
      'J’ai lu tes messages. Tous.',
      'Ce n’est pas toi, c’est ton odeur.',
      'Assieds-toi. Non, pas là, c’est encore mouillé.',
    ],
    idees: [
      'Je garde le chien. Tu gardes ta mère.',
      'Je sais. C’est mon frère.',
      'On peut finir la série, d’abord ?',
      'Tu ronfles en allemand.',
      'Et le crédit de la friteuse ?',
      'Je t’ai trompé, mais en semaine.',
      'Rends-moi mes trois plus belles années. Enfin, les deux.',
      'Même le chat fait ses valises.',
      'Je l’ai déjà annoncé à ta mère. Elle a applaudi.',
      'Ça tombe bien, j’avais un rendez-vous.',
    ],
  },
  enterrement: {
    label: '⚰️ Enterrement',
    contexte: 'On enterre quelqu’un. Tout le monde n’est pas triste.',
    fond: 'orgue',
    amorces: [
      'Il a bougé.',
      'C’est le bon cercueil ?',
      'Il aurait adoré le buffet.',
      'Qui a mis cette musique ?',
      'Vous le connaissiez bien, le défunt ?',
      'Il voulait être incinéré. On a oublié de l’éteindre.',
    ],
    idees: [
      'Il me devait deux cents euros.',
      'C’était mon mari. À moi aussi.',
      'Il avait l’air mieux sur la photo.',
      'Je suis venu vérifier.',
      'On rouvre ? J’ai laissé mes clés.',
      'Au moins, il ne chantera plus.',
      'C’est à quelle heure, le testament ?',
      'Il était allergique aux fleurs.',
      'Je pleure à cause des oignons du traiteur.',
      'On fait une photo tous ensemble ?',
    ],
  },
  medecin: {
    label: '🩺 Chez le médecin',
    contexte: 'Les résultats sont arrivés. Le médecin hésite à rire.',
    fond: 'tango',
    amorces: [
      'Déshabillez-vous.',
      'C’est contagieux ?',
      'J’ai vos résultats.',
      'Vous l’avez depuis longtemps ?',
      'Ça fait mal, quand j’appuie ici ? Et là ?',
      'En trente ans de carrière, je n’avais jamais vu ça.',
    ],
    idees: [
      'Seulement quand je danse.',
      'Je l’ai trouvé comme ça ce matin.',
      'Toussez. Plus fort. Maintenant, chantez.',
      'Je vais appeler un collègue. Et un photographe.',
      'Ça va repousser ?',
      'Je suis vétérinaire, en fait.',
      'C’est remboursé, au moins ?',
      'Gardez vos chaussettes, par pitié.',
      'Il va falloir arrêter la raclette.',
      'Ma femme a le même, en plus gros.',
    ],
  },
  politique: {
    label: '🏛️ Débat politique',
    contexte: 'Deux candidats, aucun programme, beaucoup de mauvaise foi.',
    fond: 'martiens',
    amorces: [
      'Laissez-moi finir !',
      'Je ne démissionnerai pas.',
      'Mon bilan parle pour moi.',
      'Où est passé l’argent des chaises ?',
      'Vous avez promis une piscine dans chaque ascenseur.',
      'Les Français veulent la vérité, et surtout la clim.',
    ],
    idees: [
      'C’est la faute des précédents. Donc de moi.',
      'Je n’étais pas au courant, et j’ai signé.',
      'Votre question est excellente. Au revoir.',
      'Ma secrétaire, c’est aussi ma sœur. Et mon chauffeur.',
      'Je dors très bien, surtout en réunion.',
      'Votez pour moi, il y a des chips.',
      'Je propose une taxe sur les beaux-frères.',
      'Les valises ? Du linge.',
      'Je vous ai laissé parler, c’était une erreur.',
      'On fera une commission. Puis un barbecue.',
    ],
  },
  realite: {
    label: '🏝️ Téléréalité',
    contexte: 'Une villa, une trahison, et un filtre à piscine cassé.',
    fond: 'tango',
    amorces: [
      'T’es sérieux, là ?',
      'Tu m’as trahi.',
      'Je suis trop vraie, moi.',
      'Qui a mangé mon avocat ?',
      'Franchement, je suis là pour trouver l’amour.',
      'Il paraît que tu as parlé dans mon dos, à la piscine.',
    ],
    idees: [
      'Je pleure pas, c’est mes faux cils.',
      'Wesh, la famille, c’est sacré. Enfin, la mienne.',
      'Je l’aime depuis hier soir.',
      'C’est du respect, en fait. Mais méchant.',
      'J’ai dit ça, mais pas comme ça.',
      'On n’a pas les mêmes valeurs. Ni les mêmes seins.',
      'Je quitte l’aventure. Après le dîner.',
      'Regarde-moi dans les abdos.',
      'La prod’ m’avait dit de pas le dire.',
      'De base, je suis une personne gentille.',
    ],
  },
  cuisine: {
    label: '🍳 Émission de cuisine',
    contexte: 'Le chef goûte. Il n’aurait pas dû.',
    fond: 'cirque',
    amorces: [
      'C’est cru.',
      'Goûtez-moi ça.',
      'Il y a quoi, là-dedans ?',
      'Vous avez dressé ça avec les pieds ?',
      'Aujourd’hui, on prépare un plat de chez moi.',
      'Il vous reste dix secondes, et la cuisine brûle.',
    ],
    idees: [
      'C’est un hommage à ma grand-mère. Elle est dedans.',
      'Ça croque, c’est normal, c’est l’assiette.',
      'J’ai mis trois litres de beurre. Pour la légèreté.',
      'Il bouge encore, c’est la fraîcheur.',
      'On dirait la cantine, mais en prison.',
      'Le secret, c’est de ne pas regarder.',
      'Je l’ai trouvé dans la cave.',
      'Servez avec un avocat. Commis d’office.',
      'J’en reprendrais bien, mais je veux vivre.',
      'C’est du chat ? Non, c’était son nom.',
    ],
  },
  horreur: {
    label: '👻 Film d’horreur',
    contexte: 'Il y a quelqu’un dans la maison. Et il a de l’humour.',
    fond: 'orgue',
    amorces: [
      'Tu as entendu ?',
      'Il est derrière toi.',
      'On se sépare. Vite.',
      'La cave est ouverte.',
      'Pourquoi le voisin nous regarde avec une hache ?',
      'Cette maison était vraiment très, très bon marché.',
    ],
    idees: [
      'C’est juste ma mère.',
      'Va voir. Moi, je garde le canapé.',
      'Prends la poêle, je prends la fuite.',
      'Il veut juste le code du wifi.',
      'Laisse, je vais crier moins fort.',
      'Je suis mort depuis mardi, personne n’a rien vu.',
      'On aurait dû prendre l’hôtel.',
      'Il a dit « bonsoir », il est poli.',
      'Mange-le lui, il est plus tendre.',
      'Encore un coup comme ça, et je rends les clés.',
    ],
  },
} as const satisfies Record<string, Theme>;

export type ThemeId = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as [ThemeId, ...ThemeId[]];
export const theme = (id: ThemeId): Theme => THEMES[id];

const ENFANT =
  /fr[èe]re|m[èe]re|p[èe]re|s[œo]e?ur|enfant|fils|fille|gar[cç]on|gamin|petit|b[ée]b[ée]|[ée]l[eè]ve|ado|jeune/i;
/** Une parodie coquine ne se joue ni avec des enfants, ni en famille. */
export const entreAdultes = (scene: Scene): boolean =>
  rolesDe(scene).every((r) => !ENFANT.test(scene.roles[r] ?? '')) && !ENFANT.test(scene.titre);

export const DUREE_MAX_S = 12;
export const REPLIQUES_PAR_VOIX = 2;
const DUREE_MIN_S = 3.5;

/**
 * Coupe une scène en extraits courts, sans chevauchement : douze secondes au plus, au moins deux personnages, et pas
 * plus de deux répliques chacun.
 */
export function extraits(scene: Scene): Scene[] {
  const out: Scene[] = [];
  let i = 0;
  while (i < scene.repliques.length) {
    const groupe: Replique[] = [];
    const compte: Partial<Record<Role, number>> = {};
    const avant = scene.repliques[i - 1];
    const debut = Math.max(avant ? avant[2] : scene.debut, scene.repliques[i]![1] - 0.8);
    for (let j = i; j < scene.repliques.length; j++) {
      const r = scene.repliques[j]!;
      if (r[2] - debut > DUREE_MAX_S - 0.4 || (compte[r[0]] ?? 0) >= REPLIQUES_PAR_VOIX) break;
      compte[r[0]] = (compte[r[0]] ?? 0) + 1;
      groupe.push(r);
    }
    const suivante = scene.repliques[i + groupe.length];
    i += Math.max(1, groupe.length);
    if (groupe.length < 2 || Object.keys(compte).length < 2) continue;
    const derniere = groupe[groupe.length - 1]![2];
    const fin = Math.min(suivante ? suivante[1] : scene.fin, derniere + 0.8, debut + DUREE_MAX_S);
    if (fin - debut < DUREE_MIN_S) continue;
    // Les personnages muets dans l’extrait disparaissent ; les autres reprennent les lettres dans l’ordre.
    const presents = rolesDe(scene).filter((r) => compte[r]);
    const lettre = (r: Role) => ROLES[presents.indexOf(r)]!;
    out.push({
      ...scene,
      id: `${scene.id}~${out.length + 1}`,
      roles: Object.fromEntries(presents.map((r) => [lettre(r), scene.roles[r]])),
      debut,
      fin,
      repliques: groupe.map((r) => [lettre(r[0]), r[1], r[2], r[3]] as const),
    });
  }
  return out;
}

/** Première réplique imposée, à la mesure de l’extrait ; les autres restent blanches. */
export function amorcer(scene: Scene, id: ThemeId, random: () => number): string[] {
  const [, debut, fin] = scene.repliques[0]!;
  const { amorces } = theme(id);
  const tiennent = amorces.filter((t) => t.length <= (fin - debut) * 15 + 3);
  const choix = tiennent.length > 0 ? tiennent : [...amorces].sort((a, b) => a.length - b.length).slice(0, 1);
  const premiere = choix[Math.floor(random() * choix.length)]!;
  return scene.repliques.map((_, i) => (i === 0 ? premiere : ''));
}
