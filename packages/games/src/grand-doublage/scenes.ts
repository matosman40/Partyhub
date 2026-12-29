/**
 * Scènes du Grand doublage. Première ligne : titre | bruit | ambiance. Deuxième : la situation, lue par le narrateur.
 * Puis huit répliques « personnage : texte », jouées dans l’ordre. À trois ou quatre, on ne garde que les six premières.
 */
export interface Replique {
  qui: string;
  texte: string;
}
export interface Scene {
  id: string;
  titre: string;
  bruit: string;
  ambiance: string;
  situation: string;
  repliques: Replique[];
}
const L = `Accouchement en trottinette | Un klaxon | cirque
Une femme va accoucher. Le taxi est en grève. Il reste une trottinette, et un inconnu très motivé.
La future maman : Accélérez, il arrive, et il a déjà l’air pressé !
Le conducteur : Tenez-vous au guidon, pas à mon cou, je suis chatouilleux !
Le bébé : C’est non. Vu d’ici, je préfère rester.
Le policier : Papiers du véhicule, du conducteur et du bébé, s’il vous plaît.
La future maman : Le permis, je vais vous le mettre au même endroit que le bébé !
Le conducteur : Félicitations, c’est une batterie vide.
Une passante : Moi, à mon époque, on accouchait en marchant.
Le bébé : Bon, je sors, mais je garde le casque.
#
Le chirurgien stagiaire | Un battement de cœur | suspense
Bloc opératoire numéro trois. Le chirurgien est en vacances. Son stagiaire a regardé deux vidéos.
Le stagiaire : Ne bougez pas, c’est ma première, et sûrement votre dernière.
Le patient : Pardon, l’anesthésie, elle marche à partir de quand ?
L’infirmière : Docteur, ça, c’est votre sandwich.
Le stagiaire : Alors qu’est-ce que je viens de recoudre ?
Le patient : Je sens comme un goût de thon.
L’infirmière : Il manque un rein, une pince et ma montre.
La montre : Il est quatorze heures, dans le foie.
Le stagiaire : On referme, et on dit que c’était l’appendicite.
#
Enterrement avec animation | Une cloche | orgue
On enterre tonton Marcel. La famille a pris la formule avec DJ, parce qu’elle était en promotion.
Le DJ : Faites du bruit pour Marcel, il ne vous entend pas !
La veuve : Baissez les basses, le cercueil se déplace.
Le curé : Mes frères, mes sœurs, les mains en l’air.
Tonton Marcel : Excusez-moi, quelqu’un a mis l’alarme de mon téléphone ?
La veuve : Recouche-toi, on a déjà payé les petits fours.
Le DJ : Marcel est de retour, on ouvre le bar !
Le notaire : Dans ce cas, je vais reprendre la maison, la voiture et le chien.
Tonton Marcel : Finalement, refermez, je suis mieux dedans.
#
Vampire chez le dentiste | La roulette du dentiste | espion
Un vampire de six cents ans a une carie. Le seul rendez-vous libre est à midi, plein soleil.
Le dentiste : Ouvrez grand. Ah oui. Quand même.
Le vampire : Je saigne des gencives, et honnêtement, c’est délicieux.
L’assistante : Docteur, il n’apparaît pas sur la radio.
Le dentiste : Ça tombe bien, sa mutuelle non plus.
Le vampire : Vous avez un très joli cou, pour un arracheur de dents.
L’assistante : Je tire le rideau pour y voir plus clair ?
Le vampire : Non ! Pas le rideau, pas le ri…
Le dentiste : Passez un coup de balai, et faites entrer le loup-garou.
#
Divorce chez les super-héros | Une explosion | western
Capitaine Tornade et Madame Laser divorcent. Le juge est un homme ordinaire, assis trop près.
Le juge : Qui garde la maison, enfin ce qu’il en reste ?
Capitaine Tornade : Elle a fondu ma mère, votre honneur !
Madame Laser : Elle m’avait regardée de travers, moi aussi.
Le juge : Et l’enfant, il est où, l’enfant ?
L’enfant invisible : Je suis là depuis trois ans, merci de demander.
Capitaine Tornade : Je veux récupérer ma cape, elle dort dedans.
Madame Laser : Je l’ai donnée au chien, il vole mieux que toi.
Le juge : Le tribunal garde le chien. Séance levée, au sens propre.
#
Réunion de tueurs à gages | Des pas dans un couloir | espion
Séminaire annuel des tueurs à gages. À l’ordre du jour : les notes de frais, et qui a tué le traiteur.
La directrice : Qui a mis « grenade » dans fournitures de bureau ?
Le Serbe : C’était pour casser la glace, madame.
Le stagiaire : Moi, j’ai pas encore tué, mais j’ai fait peur à un monsieur.
La directrice : On applaudit Kevin, première semaine.
Mamie Silence : Moi, à votre âge, j’avais déjà fini le village.
Le Serbe : Quelqu’un a goûté le café ? Il a un goût d’assurance vie.
Le stagiaire : Ah, c’était pas du sucre, dans la petite fiole ?
La directrice : Bon. La réunion est levée, et la moitié de l’équipe aussi.
#
Le chat a appelé la police | Un chat en colère | melo
Vingt-trois heures. Un chat porte plainte contre son humain. L’inspecteur prend ça très au sérieux.
Le chat : Il a ouvert la boîte, monsieur l’agent, et il me l’a montrée. Vide.
L’inspecteur : Il vous a touché le ventre ? Montrez-moi où, sur la peluche.
L’humain : Mais c’est lui qui me vomit dans les chaussures !
Le chat : C’était un cadeau, et il l’a piétiné.
L’inspecteur : Menottes. Et vous, vous le grattez derrière les oreilles, exécution.
L’humain : Je demande un avocat !
L’avocat chien : Objection, balle, objection !
Le chat : Je garde l’appartement. Il peut rester, mais dans le carton.
#
Premier rendez-vous raté | Du verre qui se brise | slow
Un premier rendez-vous, dans un restaurant trop chic. Chacun a menti sur sa fiche, et le serveur a tout lu.
Elle : Tu disais un mètre quatre-vingt-cinq.
Lui : C’était en comptant l’échelle.
Le serveur : Monsieur prendra l’eau du robinet, comme avec les trois précédentes ?
Elle : Les trois précédentes de ce soir ?
Lui : Chérie, je peux tout expliquer, ma femme aussi.
Sa femme : Bonsoir. Je prendrai le homard, et la maison.
Le serveur : Je vous mets l’addition, ou j’appelle directement les pompiers ?
Elle : Gardez-le, moi je repars avec le serveur.
#
Le Père Noël est au chômage | Un feu de cheminée | tango
Le vingt-six décembre, le Père Noël pointe à l’agence pour l’emploi. Sa conseillère a été une enfant déçue.
La conseillère : Un seul jour travaillé par an, et vous appelez ça une carrière ?
Le Père Noël : Je fais tout à la main, madame, sauf les enfants.
Le lutin : Douze heures par jour, payés en sucre d’orge, on en parle ?
La conseillère : Compétences : entre chez les gens la nuit. C’est noté.
Le Père Noël : J’ai aussi le permis renne.
Le renne : Parlons-en, du permis. J’ai encore la cheminée dans le dos.
La conseillère : En mille neuf cent quatre-vingt-douze, j’avais demandé un poney.
Le Père Noël : Il était dans le sac, madame. Trop longtemps.
#
Les extraterrestres font du camping | Un vaisseau spatial | martiens
Une soucoupe se pose au camping municipal. Ils viennent conquérir la Terre, mais il reste un emplacement.
Le chef martien : Terriens, soumettez-vous, ou indiquez-nous les douches.
Le gérant : C’est complet, sauf à côté des poubelles, et sans rayon laser après vingt-deux heures.
La soldate martienne : Chef, ils ont une arme terrible, ça s’appelle l’apéro.
Le voisin en claquettes : Tiens, mon grand, goûte ça, c’est ma prune.
Le chef martien : Je ne sens plus mes tentacules. C’est normal ?
Le gérant : La taxe de séjour, c’est par tête. Vous en avez combien ?
La soldate martienne : On annule l’invasion, il y a concours de pétanque.
Le voisin en claquettes : Ils sont verts, mais ils savent perdre.`;

export const SCENES: readonly Scene[] = L.split('\n#\n').map((bloc) => {
  const [tete, situation, ...lignes] = bloc.split('\n');
  const [titre, bruit, ambiance] = tete!.split(' | ') as [string, string, string];
  return {
    id: titre,
    titre,
    bruit,
    ambiance,
    situation: situation!,
    repliques: lignes.map((l) => {
      const i = l.indexOf(' : ');
      return { qui: l.slice(0, i), texte: l.slice(i + 3) };
    }),
  };
});

/** Consigne de jeu secrète, révélée au moment du vote. */
export const CONSIGNES = `en pleurant toutes vos larmes
comme un commentateur sportif
en chuchotant, très près du micro
avec un accent que vous ne maîtrisez pas
comme si vous aviez la bouche pleine
avec une voix de grand méchant
comme un présentateur météo
en chantant
en ayant très envie d’aller aux toilettes
comme un robot en fin de batterie
avec une voix de bébé
comme si vous lisiez un horaire de train
en étant mort de rire
avec beaucoup trop de sensualité
comme un sergent instructeur
comme si vous veniez de courir dix kilomètres
avec la voix de quelqu’un de très, très vieux
en étant terrifié par votre propre voix`.split('\n');
