import type { FilmId } from './films.js';
import type { Replique, Role, Scene } from './scenes.js';

/**
 * Scènes de dessins animés et de vieilles publicités télévisées, avec leurs répliques. Les minutages viennent des
 * sous-titres de Commons ; les textes sont écrits pour PartyHub et ne traduisent pas l’original.
 *
 * Une ligne par réplique : « A12.3-14.5 Le texte ».
 */
function ecrite(film: FilmId, id: string, titre: string, personnages: readonly string[], lignes: string): Scene {
  const roles: Partial<Record<Role, string>> = {};
  personnages.forEach((p, i) => {
    roles['ABCD'[i] as Role] = p;
  });
  const repliques = lignes
    .trim()
    .split('\n')
    .map((l): Replique => {
      const x = /^\s*([A-D])([\d.]+)-([\d.]+) (.+)$/.exec(l);
      if (!x) throw new Error(`Réplique illisible : ${l}`);
      return [x[1] as Role, Number(x[2]), Number(x[3]), x[4]!.trim()];
    });
  const debut = Math.max(0, repliques[0]![1] - 1);
  return { id, film, titre, roles, debut, fin: repliques[repliques.length - 1]![2] + 1, repliques };
}

export const VARIEES: readonly Scene[] = [
  // Dessins animés
  ecrite(
    'lutins',
    'sf-rando',
    'La randonnée',
    ['La blonde', 'Le costaud', 'L’intello'],
    `
    A28.4-30.8 Qui a invité la fille de la mairie ?
    A30.8-34.7 Si elle me montre encore un champignon, je la plante à côté.
    B34.7-39.5 Du calme, mon petit flan. Elle porte les sacs, nous on porte le deuil.
    A39.5-42.6 Et on boit jusqu’à oublier nos prénoms !
    B42.6-44.2 C’est quoi, le mien ?
    C44.2-48.6 Allez, on avance ! Plus que quarante kilomètres et une amputation !
    C48.6-53.7 J’ai appelé notre groupe « Les Tiques heureuses ». Ça nous colle à la peau.
    `,
  ),
  ecrite(
    'lutins',
    'sf-saucisses',
    'Le barbecue',
    ['Le chef', 'L’intello', 'La blonde', 'Le cuistot'],
    `
    A100.7-104.7 Eh, le lichen ! Monte la tente, et cette fois pas sur moi !
    B104.7-108.9 Ah, l’humour. J’en parlerai à mon avocat, et à mon psy.
    A109.9-112.6 Je lui donne cinq minutes avant de pleurer.
    C112.6-116.8 Moi trois. J’ai mis des orties dans son duvet.
    A116.8-119 Et les saucisses, ça vient ?
    D119-122.5 Presque ! C’est quoi, déjà, la date sur le paquet ?
    `,
  ),
  ecrite(
    'lutins',
    'sf-decouverte',
    'Une nouvelle espèce',
    ['L’intello', 'Le costaud', 'La blonde', 'Le lutin'],
    `
    A177.4-179.6 On dirait mon ex, en plus aimable.
    B179.6-182 Ouais, et en plus grand.
    B182-185.6 On en met un en cage, et on le loue pour les anniversaires.
    C185.6-187 Ou pour les divorces !
    B187-189.9 Vous croyez que ça va au four ?
    A189.9-192.5 Il est peut-être protégé.
    B192.5-195.9 Protégé par qui ? Il fait douze centimètres.
    D195.9-199 Bonsoir. Vous venez pour l’isolation à un euro ?
    `,
  ),
  ecrite(
    'lutins',
    'sf-tisane',
    'La tisane',
    ['Le lutin', 'Le costaud'],
    `
    A210.7-214.4 Je suis le syndic de la forêt. Vous avez trois ans d’impayés.
    A214.4-219.7 On gère les feuilles, les limaces, et les disparitions de campeurs.
    B226.6-231.5 Dis, chef, on peut dormir là, ou il faut remplir un dossier ?
    A231.5-236.3 Dormez, dormez. On vous réveillera pour l’inventaire des organes.
    `,
  ),
  ecrite(
    'morevna',
    'mo-agent',
    'Le représentant',
    ['La dame', 'L’agent'],
    `
    A55-57.7 C’est vous, pour la fibre ?
    B59.9-61.6 N’approchez pas !
    B61.7-63.6 Je suis de la redevance télé !
    A64.6-67.1 Ah. J’en ai déjà trois comme vous.
    A67.8-70.6 Ils sont au congélateur, entre les glaces et mamie.
    `,
  ),
  ecrite(
    'morevna',
    'mo-voisins',
    'La fête des voisins',
    ['La copine', 'La patronne'],
    `
    A99.5-105 Je ne comprends pas. On n’a pas d’argent, pas de goût, pas de chauffage…
    A105.8-109.6 …et ils viennent tous sonner chez nous…
    A109.8-111.4 …comme des huissiers !
    B111.8-113.6 Ce sont des huissiers.
    A113.8-115.6 Ah. Ça change tout.
    A118.4-120.4 On fait quoi, on ouvre ?
    B120.6-122.2 Jamais de la vie !
    A122.6-125.2 Et la musique, on la baisse, ou on la vend ?
    `,
  ),
  ecrite(
    'morevna',
    'mo-consignes',
    'Je pars en week-end',
    ['La copine', 'La patronne'],
    `
    A147.7-149.3 Et là, tu files ?
    B149.6-152.2 À un stage de poterie. Avec un faux passeport.
    B152.4-155.2 Tu arroses les plantes, tu nourris le notaire…
    A155.4-156.7 On a un notaire ?
    B156.9-161.7 …à la cave. S’il crie, tu montes le son. S’il se tait, tu ouvres une fenêtre.
    B161.9-164.1 Voilà les clés, et l’adresse de l’avocat.
    B164.2-168.6 Et surtout, tu ne regardes jamais dans le bac à légumes.
    A168.8-169.6 Pourquoi ?
    B169.8-172.2 Les courgettes parlent.
    `,
  ),
  ecrite(
    'potion',
    'pc-zombie',
    'Le télé-achat de la mort',
    ['Le présentateur', 'La vendeuse'],
    `
    A183.3-187.4 Et maintenant, le produit que même la Sécu ne rembourse plus !
    B189.8-191.5 Chers clients…
    B192-195 …votre belle-mère vous manque ? Moi non plus…
    B195.7-197.4 …voici « Reviens, Monique » !
    A208-209.7 Oh ! Elle bouge !
    `,
  ),
  ecrite(
    'potion',
    'pc-chic',
    'La concurrence',
    ['La rivale', 'Le présentateur'],
    `
    A225.2-227.3 Mon produit, lui, est interdit.
    A227.8-231.8 Trois pays me recherchent, et un camping…
    A236.5-238.4 …c’est la laque pour volailles !
    B241.1-243.7 Quel brushing !
    B244-245.8 On dirait ma coiffeuse !
    B246.3-250.8 Avec ça, même un poulet surgelé peut se présenter aux élections !
    `,
  ),
  ecrite(
    'potion',
    'pc-timide',
    'La candidate timide',
    ['La timide', 'Le présentateur', 'La rivale'],
    `
    A266.3-268.1 Non, mon produit est intime !
    A268.5-271.6 Et puis ça a déjà mangé mon cousin.
    B272.4-275.5 Mesdames, messieurs, elle se dégonfle. Comme mon mariage.
    C275.5-277.4 Donne-moi ça, la moule !
    C277.7-279.5 Qu’est-ce que ça peut faire ?
    C279.7-283.5 Au pire, on perd un village. Personne n’y va, de toute façon.
    A284.6-286.9 Mais c’est du laxatif…
    A288-290.8 …POUR BALEINES !
    `,
  ),
  ecrite(
    'dover',
    'db-traitre',
    'Le pilier de bar',
    ['Le méchant', 'Sa conscience'],
    `
    A178.7-182.5 Tiens, les trois témoins de mon mariage.
    B183.1-184.7 Ceux qui ont ri.
    A184.9-187.5 Et avec qui ? Avec Josiane.
    A189.1-191.8 Ah, Josiane… Ses yeux, sa bouche…
    B191.9-195.3 …son livret A.
    A199.4-201.9 Je les maudis tous les trois !
    B202.1-203.7 Surtout celui du milieu !
    `,
  ),
  // Télévision
  ecrite(
    'cafe',
    'wk-explosion',
    'Le café qui tue',
    ['Le vendeur', 'Le grognon'],
    `
    A1-4.5 Bonjour ! Avez-vous pensé à votre contrat obsèques ?
    B4.5-5.4 Non, je suis a…
    A6.4-7.7 Et voilà. Trop tard.
    A12-13.7 Un petit prélèvement mensuel ?
    B13.7-15.1 Non, juste la tarte !
    A15.9-18.1 Livrée. Et les frais de dossier ?
    A21.6-22.8 On signe où ?
    B25.1-26.2 Partout ! Partout !
    `,
  ),
  ecrite(
    'cafe',
    'wk-dodo',
    'La médecine douce',
    ['Le docteur', 'Le patient'],
    `
    A32.7-35 Avec ma méthode, on dort en trois secondes.
    B35-36.7 Impossible, je suis insomniaque
    A37.7-39.4 Deux secondes. C’est un record.
    A42-44 À quand remonte votre vaccin ?
    B44.1-45.9 Je me soigne aux huîtres, moi !
    A46.6-48.2 On va débrancher les huîtres.
    B48.7-50.6 Je parle à mon grille-pain !
    A50.6-52 Et il répond quoi ?
    B52.1-54 Que vous n’avez pas le diplôme !
    A54-55.5 Sale petit mouchard.
    `,
  ),
  ecrite(
    'cafe',
    'wk-service',
    'Service client',
    ['Le conseiller', 'Le client'],
    `
    A59.3-61.1 Êtes-vous satisfait de votre box ?
    B61.1-62.6 Non, elle ne marche pas !
    A63.4-65.3 Merci. Votre dossier est clos.
    B70.1-73.5 Moi je travaille ici, et le patron est un escroc !
    A74.9-76.9 Le patron vous passe le bonjour !
    B81.2-84.5 Je résilie ! Vous m’entendez ? Je résilie tout !
    `,
  ),
  ecrite(
    'epicerie',
    'fo-allee',
    'Annonce au rayon deux',
    ['L’épicier', 'La cliente'],
    `
    A2.4-6.4 Votre attention, mesdames. Le voleur de jambon est parmi nous.
    A6.4-8.2 Il est au rayon deux.
    A8.2-13.3 Il porte un manteau, il a l’air innocent, et il sent très fort le jambon.
    B13.3-14.8 Monsieur Gérard…
    B14.8-16.1 …c’est votre fils.
    B16.1-19.1 Vous le dénoncez à chaque fois qu’il a faim ?
    A19.1-21.3 Je n’ai plus de fils, j’ai des pertes.
    B21.3-22.6 C’est moche.
    A22.6-26.2 Ce qui est moche, madame, c’est le prix du jambon.
    B26.2-28 Et le petit, il est à combien ?
    `,
  ),
  ecrite(
    'epicerie',
    'fo-mari',
    'Le café du mari',
    ['L’épicier', 'La cliente'],
    `
    A29-33.8 Celui-là, c’est le café spécial maris. Une tasse, et il ne ronfle plus.
    A33.8-34.7 Plus du tout.
    A34.7-41.6 Le goût est normal, la couleur est normale, et la police scientifique adore l’arôme.
    A41.6-44.8 Ma femme m’en fait tous les matins. J’ai les jambes froides.
    B44.8-47.3 Et ça se conserve, un mari ?
    B47.3-50.4 Parce que le mien, je voudrais le garder jusqu’aux soldes.
    A50.4-54.4 Ah, madame Brun, vu la taille du vôtre, prenez-en deux boîtes.
    `,
  ),
  ecrite(
    'chips',
    'mu-chips',
    'Le débat du soir',
    ['L’expert', 'La bête'],
    `
    A0.9-7.8 Bonsoir. Ce soir, faut-il encore inviter la famille à Noël ?
    B7.9-9.1 NON ! TATA TRICHE !
    A9.2-13 Mon invité représente ici les gens qui ont trop bu à l’apéritif.
    A13.1-16.7 Il est venu avec ses preuves, et son fromage.
    B16.8-18.2 FROMAGE !
    A18.4-22.8 Respirez entre deux phrases, il y a des gens à table.
    B22.9-24.4 J’AI MANGÉ LE MICRO !
    `,
  ),
  ecrite(
    'pubs',
    'pb-champion',
    'Le conseil du champion',
    ['Le champion', 'Son dentiste'],
    `
    A481.7-487.5 Salut ! Moi, c’est Bernard. J’ai arrêté l’école en maternelle, et regardez-moi !
    A487.5-491.2 Mon secret ? Je mange des cailloux au petit déjeuner.
    B491.2-494.9 Des cailloux français, cueillis à la main sur des parkings.
    B494.9-500 Moi je suis son dentiste, et grâce à lui, j’ai un bateau.
    A500-505.7 Alors achetez Gravillons ! Un bol le matin, et vous coulez comme moi à la piscine !
    `,
  ),
];
